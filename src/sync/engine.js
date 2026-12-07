// src/sync/engine.js — moteur de synchronisation : machine à états, déclencheurs, erreurs et reprise, vérification « dépôt privé ».
// Entrées : `{ provider, codec, clock, port, limiter, now, timers, dataFormat, upgrade?, env?, random? }` ; le port est `{ snapshot(), apply(partiel), readSync(), writeSync(obj) }`.
// Sorties : createEngine → { start, stop, notifyChange, syncNow, getStatus, subscribe, canHistory, history, readVersion } ; ni `state`, ni stockage, ni réseau, ni DOM en direct (tout est injecté).

import { PUSH_DEBOUNCE_MS, RATELIMIT_MIN_WAIT_MS, REPO_CHECK_MS } from './config.js';
import { newSession, runCycle, stampLocal } from './cycle.js';
import { SyncError } from './errors.js';
import { statusMessage } from './messages.js';
import { attachTriggers } from './triggers.js';

const CANCELLED = Symbol('cycle annulé');
/** Erreurs sans reprise automatique : « Réessayer » (syncNow) ou nouveaux paramètres, selon `messages.js`. */
const NO_AUTO = new Set(['auth', 'notfound', 'public', 'format', 'upgrade']);
const RANK = { manual: 3, online: 2 };
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * `port.snapshot()` : l'état utilisateur courant (jamais modifié par le moteur) ; `port.apply(partiel)` : écrit ces champs de premier niveau dans l'état
 * (assainis, sans écho) ; `readSync()` / `writeSync(obj)` : la clé `sync` (`writeSync` renvoie faux si le stockage est plein). `timers` : `{ setTimer, clearTimer }`.
 * `env` (facultatif) : `{ doc, win, nav }`, les objets de la page ; sans lui, aucun déclencheur d'événement n'est branché. `status` : `off`, `syncing`, `idle`,
 * `pending`, `offline`, `error`, `blocked` ; `replaced` : modifications locales non envoyées remplacées par celles d'un autre appareil au dernier cycle (à signaler une fois par valeur de `cycles`) ; `kind` précise `error` (`auth`, `notfound`, `public`, `conflict`, `ratelimit`, `server`, `format`, `storage`, `upgrade`)
 * et `offline` (`network`). `upgrade(records, fromFormat)` (facultatif) migre un dépôt d'un ancien format, que le cycle réécrit ; sans lui : erreur `upgrade`, sans écriture.
 */
export function createEngine({ provider, codec, clock, port, limiter, now, timers, dataFormat, upgrade = null, env = null, random = Math.random }) {
  for (const [name, dep] of Object.entries({ provider, codec, clock, port, limiter, now, timers })) if (!dep) throw new TypeError(`createEngine : « ${name} » est requis`);
  if (!Number.isInteger(dataFormat)) throw new TypeError('createEngine : « dataFormat » = entier');
  const s = newSession();
  const listeners = new Set();
  const handles = new Map(); // minuteur → rejet de l'attente qu'il porte (null pour un minuteur simple)
  const waiters = [];
  let started = false; let epoch = 0; let running = null; let queued = null; let keepalive = false;
  let status = 'off'; let kind = null; let retryAt = null; let lastSyncAt = null; let lastCycleAt = null;
  let cycles = 0; let replaced = 0; let failures = 0; let storageFull = false; let checkDue = true; let lastCheckAt = -Infinity;
  let loaded = {}; let debounce = null; let retry = null; let repoTimer = null; let detach = null; let last = '';

  const arm = (fn, ms, reject = null) => { const h = timers.setTimer(() => { handles.delete(h); fn(); }, ms); handles.set(h, reject); return h; };
  const disarm = (h) => { if (h !== null) { timers.clearTimer(h); handles.delete(h); } return null; };
  const sleep = (ms) => new Promise((resolve, reject) => { arm(resolve, ms, reject); });
  const online = () => env?.nav?.onLine !== false;

  const snapshot = () => ({ status, kind, message: status === 'blocked' ? statusMessage('blocked') : statusMessage(kind, { retryAt }), retryAt, lastSyncAt, dirty: s.dirty, replaced, cycles });
  function emit() {
    const snap = snapshot();
    const sig = JSON.stringify(snap);
    if (sig === last) return;
    last = sig;
    for (const fn of [...listeners]) { try { fn(snap); } catch { /* un écouteur en échec n'arrête pas les autres */ } }
  }
  function setStatus(next, nextKind = null, nextRetryAt = null) { status = next; kind = nextKind; retryAt = nextRetryAt; emit(); }
  const settled = () => waiters.splice(0).forEach((resolve) => resolve(snapshot()));

  /** Écrit la clé `sync` (champs inconnus conservés). Faux si le stockage refuse l'écriture : le cycle continue en mémoire (cas 34). */
  function persist() {
    let ok = false;
    try { ok = port.writeSync({ ...loaded, clock: clock.snapshot(), meta: s.meta, rev: s.rev, dirty: s.dirty, lastSyncAt }) !== false; } catch { ok = false; }
    storageFull = !ok;
    return ok;
  }

  const autoOk = () => status === 'idle' || status === 'pending' || (status === 'error' && kind === 'storage');
  function allowed(reason) {
    if (!started || status === 'blocked') return false;
    if (reason === 'manual' || reason === 'retry') return true;
    return reason === 'online' ? autoOk() || status === 'offline' : autoOk();
  }

  /** Demande un cycle ; les demandes reçues pendant un cycle sont regroupées en un seul cycle suivant. Résout à la fin du cycle qui la sert. */
  function request(reason, { leave = false } = {}) {
    if (!started || (!running && !allowed(reason))) return Promise.resolve(snapshot());
    if (leave) keepalive = true;
    return new Promise((resolve) => {
      waiters.push(resolve);
      if (!running) launch();
      else if ((RANK[reason] ?? 1) > (RANK[queued] ?? 0)) queued = reason;
    });
  }

  function launch() {
    const mine = waiters.splice(0);
    const token = {};
    running = token;
    const withKeepalive = keepalive;
    keepalive = false;
    cycle(withKeepalive, mine, token);
  }

  /** Horodate les modifications faites jusqu'ici (sans réseau) et écrit la clé `sync` : à l'heure de la modification, pas de la reconnexion. */
  function stampNow() { stampLocal({ port, clock }, s); persist(); }
  function onDebounce() { debounce = null; stampNow(); request('auto'); }
  function armDebounce() { debounce = disarm(debounce); debounce = arm(onDebounce, PUSH_DEBOUNCE_MS); }
  function scheduleRetry(ms) { retry = disarm(retry); retry = arm(() => { retry = null; request('retry'); }, ms); }

  function fail(err) {
    failures += 1;
    const k = err.kind;
    if (NO_AUTO.has(k)) return setStatus('error', k);
    const wait = k === 'ratelimit' ? Math.max(err.retryAfterMs ?? 0, RATELIMIT_MIN_WAIT_MS) : limiter.backoffMs(failures, random);
    if (k === 'network' && !online()) return setStatus('offline', 'network'); // l'événement `online` reprend
    scheduleRetry(wait);
    return setStatus(k === 'network' ? 'offline' : 'error', k, now() + wait);
  }

  function succeed(outcome) {
    failures = 0;
    if (outcome === 'blocked') { debounce = disarm(debounce); return setStatus('blocked'); }
    if (outcome === 'upgrade') return setStatus('error', 'upgrade');
    if (storageFull) { if (s.dirty && debounce === null) armDebounce(); return setStatus('error', 'storage'); }
    if (!online()) return setStatus('offline', 'network');
    if (s.dirty && debounce === null) armDebounce();
    return setStatus(s.dirty ? 'pending' : 'idle');
  }

  async function cycle(withKeepalive, mine, token) {
    const my = epoch;
    const alive = () => { if (epoch !== my) throw CANCELLED; };
    const slot = async (type) => { const wait = limiter.reserve(type); if (wait > 0) await sleep(wait); alive(); };
    retry = disarm(retry); debounce = disarm(debounce); replaced = 0;
    setStatus('syncing');
    let outcome = null; let failure = null;
    try {
      if (!s.privateOk || checkDue || now() - lastCheckAt >= REPO_CHECK_MS) { // à chaque démarrage, puis toutes les REPO_CHECK_MS
        await slot('read');
        const res = await provider.check();
        alive();
        lastCheckAt = now(); checkDue = false; s.privateOk = res?.isPrivate === true;
        if (!s.privateOk) throw new SyncError('public', 'Dépôt public : synchronisation refusée.');
      }
      ({ outcome } = await runCycle({ provider, codec, clock, port, dataFormat, upgrade, slot, alive, persist }, s, { keepalive: withKeepalive }));
      alive();
    } catch (e) {
      if (e === CANCELLED || epoch !== my) { mine.forEach((resolve) => resolve(snapshot())); return; }
      failure = e instanceof SyncError ? e : new SyncError('server', 'Erreur inattendue.'); // aucun message d'origine : il pourrait citer le jeton
    }
    lastCycleAt = now(); cycles += 1; replaced = s.replaced; s.replaced = 0;
    if (!failure && outcome === 'ok') lastSyncAt = now();
    persist();
    if (failure) fail(failure); else succeed(outcome);
    if (running === token) running = null;
    mine.forEach((resolve) => resolve(snapshot()));
    if (queued === null) return;
    const next = queued;
    queued = null;
    if (allowed(next)) launch(); else settled();
  }

  function notifyChange() {
    if (!started) return;
    s.gen += 1;
    if (!s.dirty) { s.dirty = true; persist(); } // l'indicateur survit à une fermeture de page ; ensuite inutile de réécrire à chaque frappe
    if (status === 'idle' || status === 'pending') setStatus('pending'); else emit();
    armDebounce(); // hors ligne ou en erreur, le minuteur n'horodate que : aucune requête n'est émise
  }

  const onLeave = () => { if (started && s.dirty) request('auto', { leave: true }); }; // envoi immédiat, `keepalive` si le texte est assez court
  function onOffline() {
    if (!started || status === 'blocked' || (status === 'error' && NO_AUTO.has(kind))) return;
    if (debounce !== null) { debounce = disarm(debounce); stampNow(); }
    retry = disarm(retry);
    if (status !== 'syncing') setStatus('offline', 'network'); // un cycle en cours se termine seul
  }
  const handlers = { onSync: (reason) => { if (reason !== 'poll' || status !== 'pending') request(reason === 'online' ? 'online' : 'auto'); }, onLeave, onOffline, lastCycleAt: () => lastCycleAt };
  function onRepoCheck() { repoTimer = arm(onRepoCheck, REPO_CHECK_MS); checkDue = true; request('auto'); }

  function start() {
    if (started) return;
    Object.assign(s, newSession());
    let saved = null;
    try { saved = port.readSync(); } catch { saved = null; }
    loaded = isObj(saved) ? saved : {};
    s.meta = isObj(loaded.meta) ? loaded.meta : {};
    s.rev = loaded.rev ?? null;
    s.dirty = loaded.dirty === true;
    lastSyncAt = Number.isFinite(loaded.lastSyncAt) ? loaded.lastSyncAt : null;
    failures = 0; cycles = 0; replaced = 0; checkDue = true; lastCheckAt = -Infinity; lastCycleAt = null; storageFull = false; queued = null; keepalive = false;
    started = true;
    status = s.dirty ? 'pending' : 'idle'; kind = null; retryAt = null; // état de départ, non annoncé : le premier changement visible est `syncing`
    if (env) detach = attachTriggers({ doc: env.doc, win: env.win, nav: env.nav, setTimer: timers.setTimer, clearTimer: timers.clearTimer, now }, handlers);
    repoTimer = arm(onRepoCheck, REPO_CHECK_MS);
    if (online()) request('auto'); else setStatus('offline', 'network');
  }

  /** Arrête tout : minuteurs, attentes, déclencheurs. Les modifications en attente sont horodatées et la clé `sync` écrite une dernière fois ; un cycle en vol est abandonné sans rien écrire. */
  function stop() {
    if (!started) return;
    stampNow();
    started = false;
    epoch += 1;
    for (const [h, reject] of handles) { timers.clearTimer(h); if (reject) reject(CANCELLED); }
    handles.clear();
    debounce = null; retry = null; repoTimer = null; running = null; queued = null; keepalive = false;
    if (detach) { detach(); detach = null; }
    setStatus('off');
    settled();
  }

  const canHistory = typeof provider.history === 'function' && typeof provider.readVersion === 'function';

  /** Une requête de lecture de l'historique : elle réserve un créneau du plafond partagé avec les cycles, attend son tour, puis s'exécute. Ni l'état ni le statut du moteur ne changent. */
  async function guarded(job) {
    const my = epoch;
    const wait = limiter.reserve('read');
    try { if (wait > 0) await sleep(wait); } catch (e) { if (e === CANCELLED) throw new SyncError('server', 'Synchronisation arrêtée.'); throw e; }
    if (epoch !== my) throw new SyncError('server', 'Synchronisation arrêtée.');
    return job();
  }

  return {
    start,
    stop,
    notifyChange,
    canHistory,
    /** Page `page` (≥ 1) des versions du fichier, de la plus récente à la plus ancienne : { entries: [{ id, at, message }], hasMore } ; lève SyncError (ou TypeError pour un argument invalide). */
    history: (page = 1) => guarded(() => provider.history({ page })),
    /** Texte (décodé par le codec) du fichier à la version `id` : { text } ; lève SyncError (ou TypeError pour un `id` invalide). */
    readVersion: (id) => guarded(async () => ({ text: codec.decode((await provider.readVersion(id)).text) })),
    syncNow: () => request('manual'),
    getStatus: snapshot,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  };
}
