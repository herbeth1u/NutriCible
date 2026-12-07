// src/store/sync.js — intégration de la synchronisation au store : port du moteur, observateur des données, verrou d'onglet, état publié (state.sync).
// Entrées : state (user, day, plan), les clés `sync`, `sync-conn` et `sync-copy` du stockage ; le moteur et le fournisseur (src/sync/), le toast (ui.js).
// Sorties : startSync, stopSync, syncNow, et pour sync-connect.js et sync-history.js : readConn, storedInfo, createPort, isSyncActive, syncEngine ; aucune requête tant que `sync-conn` est absente, et le jeton n'est jamais publié ni copié ailleurs que sous `sync-conn`.

import { nextTick, watch } from '../vue.js';
import { FORMAT } from './format/migrations.js';
import { sanitizeUser } from './format/sanitize.js';
import { sanitizeDay } from '../day.js';
import { sanitizePlan } from '../planner.js';
import { normalizeUserWeek } from '../week.js';
import { identityCodec } from '../sync/codec.js';
import { MAX_REQ_PER_MIN, MIN_WRITE_GAP_MS } from '../sync/config.js';
import { createEngine } from '../sync/engine.js';
import { createClock, newDeviceId } from '../sync/hlc.js';
import { createLimiter } from '../sync/limiter.js';
import { createProvider } from '../sync/providers/index.js';
import { plain, state } from './state.js';
import { readKey, storageAvailable, writeKey } from './storage.js';
import { readStoredUser } from './stored.js';
import { upgradeWith } from './sync-remote.js';
import { toast } from './ui.js';

const LOCK = 'nutricible-sync';
const DEVICE_ID = /^[0-9a-z]{8}$/;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

let active = false; // startSync appelé, stopSync pas encore (le moteur n'existe qu'une fois le verrou obtenu)
let engine = null;
let unsubscribe = null;
let stopWatch = null;
let abortWait = null;
let releaseLock = null;
let applying = false; // vrai pendant l'écriture de données distantes dans state et jusqu'à la fin du cycle de rendu : l'observateur les ignore (pas d'écho)
let toastedCycles = -1;

/** Paramètre saisi par l'utilisateur (`sync-conn`), ou null s'il est absent ou incomplet. */
export function readConn() {
  const c = readKey('sync-conn', null);
  return isObj(c) && typeof c.provider === 'string' && typeof c.repo === 'string' && c.repo && typeof c.token === 'string' && c.token ? c : null;
}

/** Copie de sécurité d'avant la première fusion (existence et date) et marqueur de connexion interrompue (`sync.connecting`) : seuls ces faits sont publiés. */
export function storedInfo() {
  const c = readKey('sync-copy', null);
  const interrupted = readKey('sync', null)?.connecting === true;
  return isObj(c) && isObj(c.user) ? { hasCopy: true, copyAt: Number.isFinite(c.at) ? c.at : null, interrupted } : { hasCopy: false, copyAt: null, interrupted };
}

const defaultTimers = { setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (h) => clearTimeout(h) };
const pageEnv = () => (globalThis.document ? { doc: globalThis.document, win: globalThis.window, nav: globalThis.navigator } : null);

/** Relâche `applying` une fois les observateurs passés : à appeler APRÈS les écritures dans state (nextTick attend alors le cycle de rendu en cours). */
const release = () => { nextTick(() => { applying = false; }); };

/** Remplace l'état par celui du stockage (acquisition différée du verrou : un autre onglet a pu écrire entre-temps). */
function reload() {
  const { user, day, plan } = readStoredUser();
  applying = true;
  state.user = user;
  state.day = day;
  state.plan = plan;
  state.planUndo = null;
  release();
}

/**
 * Le port du moteur : l'état utilisateur complet, et l'écriture de champs de premier niveau revalidés comme au chargement.
 * `apply(partiel, { notify: true })` : une modification de l'utilisateur (restauration de la copie de sécurité), que le moteur doit voir et envoyer.
 */
export function createPort() {
  return {
    snapshot: () => ({ ...plain(state.user), day: plain(state.day), plan: plain(state.plan) }),
    apply(partial, { notify = false } = {}) {
      const cfg = state.base.config;
      const activeMax = cfg?.activity?.max;
      const maxTweaks = cfg?.planner?.tune?.maxTweaks;
      const { day, plan, ...rest } = partial;
      const clean = sanitizeUser(rest);
      if (!notify) applying = true;
      for (const key of Object.keys(rest)) {
        if (key === 'week') state.user.week = normalizeUserWeek(state.base.week, clean.week, { activeMax });
        else if (Object.hasOwn(clean, key)) state.user[key] = clean[key];
      }
      if ('day' in partial) state.day = sanitizeDay(day, { maxTweaks, activeMax });
      if ('plan' in partial) { state.plan = sanitizePlan(plan, { adjust: cfg?.planner?.adjust, maxTweaks, activeMax }); state.planUndo = null; }
      release();
    },
    readSync: () => readKey('sync', null),
    writeSync: (obj) => writeKey('sync', obj),
  };
}

/** Publie l'état du moteur dans state.sync ; signale une seule fois par cycle les modifications locales remplacées. */
function onStatus(snap) {
  Object.assign(state.sync, { status: snap.status, lastSyncAt: snap.lastSyncAt, error: snap.message ?? null, retryAt: snap.retryAt ?? null });
  if (snap.replaced > 0 && snap.cycles !== toastedCycles) {
    toastedCycles = snap.cycles;
    toast(`${snap.replaced} modification(s) remplacée(s) par celle(s) d'un autre appareil.`);
  }
}

/** Les neuf sources de données synchronisées ; les préférences d'interface (filtres, onglet, mois, thème) n'y sont pas. */
const sources = () => [state.user.profile, state.user.meals, state.user.foods, state.user.foodEdits, state.user.deletedFoods, state.user.replacements, state.user.week, state.day, state.plan];

/** Crée et démarre le moteur : au démarrage de l'onglet détenteur, ou à l'acquisition différée du verrou (état relu du stockage avant le premier cycle). */
function launch(deps, deferred) {
  if (!active) return;
  const conn = readConn();
  if (!conn) { teardown(); return; }
  if (deferred) reload();
  const saved = readKey('sync', null);
  if (isObj(saved) && saved.connecting === true) { teardown(); Object.assign(state.sync, { repo: conn.repo, ...storedInfo() }); return; } // première connexion interrompue : aucun cycle avant sa reprise
  const base = isObj(saved) && DEVICE_ID.test(saved.deviceId) ? saved : { v: 1, deviceId: newDeviceId(), repo: conn.repo, clock: { wall: 0, cnt: 0 }, meta: {}, rev: null, dirty: false, lastSyncAt: null };
  if (base !== saved) writeKey('sync', base); // un refus (quota) laisse l'état en mémoire : le moteur le signale
  const now = deps.now ?? (() => Date.now());
  const clock = createClock({ deviceId: base.deviceId, now, state: base.clock });
  engine = (deps.createEngine ?? createEngine)({
    provider: deps.provider ?? createProvider(conn, { fetch: (...args) => globalThis.fetch(...args), label: base.deviceId }),
    codec: identityCodec,
    clock,
    upgrade: upgradeWith(clock),
    port: createPort(),
    limiter: createLimiter({ now, maxPerMin: MAX_REQ_PER_MIN, minWriteGapMs: MIN_WRITE_GAP_MS }),
    now,
    timers: deps.timers ?? defaultTimers,
    dataFormat: FORMAT,
    env: deps.env === undefined ? pageEnv() : deps.env,
  });
  toastedCycles = -1;
  unsubscribe = engine.subscribe(onStatus);
  stopWatch = watch(sources, () => { if (!applying) engine?.notifyChange(); }, { deep: true });
  Object.assign(state.sync, { repo: conn.repo, deviceId: base.deviceId, otherTab: false, ...storedInfo() });
  engine.start();
  onStatus(engine.getStatus());
}

/**
 * Démarre la synchronisation s'il y a des paramètres (`sync-conn`) et un stockage ; sinon ne fait rien : état `off`, aucune requête (cas 33).
 * Un seul onglet synchronise (cas 36) : verrou Web Locks `nutricible-sync` ; l'onglet qui ne l'obtient pas passe `state.sync.otherTab` à vrai et attend ;
 * sans Web Locks, tous synchronisent (le conflit protège le distant). `deps` (tests) : `provider`, `now`, `timers`, `env`, `locks`, `createEngine`.
 */
export function startSync(deps = {}) {
  if (active || !state.ready) return;
  try {
    const conn = readConn();
    Object.assign(state.sync, { repo: conn?.repo ?? '', deviceId: readKey('sync', null)?.deviceId ?? '', ...storedInfo() });
    if (!storageAvailable || !conn || state.sync.interrupted) return; // connexion interrompue : `connectSync` la reprend, le moteur ne démarre pas
    active = true;
    const locks = deps.locks === undefined ? globalThis.navigator?.locks : deps.locks;
    if (!locks?.request) { launch(deps, false); return; }
    const wait = new AbortController();
    abortWait = () => wait.abort();
    const run = (deferred) => { try { launch(deps, deferred); } catch { teardown(); } };
    const hold = () => (active ? new Promise((resolve) => { releaseLock = resolve; }) : Promise.resolve()); // le verrou est gardé jusqu'à stopSync
    locks.request(LOCK, { ifAvailable: true }, (lock) => {
      if (lock) { run(false); return hold(); }
      state.sync.otherTab = true; // un autre onglet synchronise : attendre son départ
      return locks.request(LOCK, { signal: wait.signal }, () => { run(true); return hold(); });
    }).catch(() => {}); // attente annulée par stopSync
  } catch {
    teardown(); // la synchronisation ne doit jamais empêcher l'appli de démarrer
  }
}

/** Arrête le moteur (modifications en attente horodatées, clé `sync` écrite) et rend le verrou ; les données et les paramètres sont conservés. */
function teardown() {
  active = false;
  stopWatch?.();
  engine?.stop();
  unsubscribe?.();
  abortWait?.();
  releaseLock?.();
  engine = unsubscribe = stopWatch = abortWait = releaseLock = null;
  Object.assign(state.sync, { status: 'off', error: null, retryAt: null, otherTab: false });
}

export const stopSync = teardown;

/** Vrai entre `startSync` et `stopSync` (le moteur peut attendre le verrou d'onglet). */
export const isSyncActive = () => active;

/** Le moteur en cours, ou null (aucun paramètre, ou onglet qui n'a pas le verrou) : pour `sync-history.js`, qui lit l'historique par lui et ne l'écrit jamais. */
export const syncEngine = () => engine;

/** Lance un cycle tout de suite (résout avec l'état du moteur) ; sans moteur, ne fait rien. */
export const syncNow = () => (engine ? engine.syncNow() : Promise.resolve(null));
