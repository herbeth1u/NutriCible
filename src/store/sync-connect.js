// src/store/sync-connect.js — connexion à un dépôt (première connexion, § 5.5), déconnexion et restauration de la copie de sécurité (§ 5.6).
// Entrées : { repo, token } saisis ; state ; les clés `sync`, `sync-conn` et `sync-copy` du stockage ; le fournisseur, le codec et le noyau de src/sync/ (réconciliation, mise à niveau).
// Sorties : connectSync, disconnectSync, restoreSyncCopy (résultats { ok, … } sans exception) ; ordre sûr : contrôle, copie de sécurité, lecture, puis seulement toute écriture.

import { nextTick } from '../vue.js';
import { FORMAT } from './format/migrations.js';
import { sanitizeUser } from './format/sanitize.js';
import { identityCodec } from '../sync/codec.js';
import { MAX_CONFLICT_RETRIES } from '../sync/config.js';
import { SyncError } from '../sync/errors.js';
import { serialize } from '../sync/file.js';
import { reconcile, toPartial } from '../sync/first-connection.js';
import { createClock, newDeviceId } from '../sync/hlc.js';
import { stamp, toRecordMap } from '../sync/merge.js';
import { cleanToken, normalizeRepo } from '../sync/params.js';
import { createProvider } from '../sync/providers/index.js';
import { fingerprint, kindOf, toRecords } from '../sync/records.js';
import { state } from './state.js';
import { readKey, removeKey, storageAvailable, writeKey } from './storage.js';
import { toast } from './ui.js';
import { storedInfo, createPort, isSyncActive, readConn, startSync, stopSync, syncNow } from './sync.js';
import { failOf, isDefault, pullRemote } from './sync-remote.js';

const DEVICE_ID = /^[0-9a-z]{8}$/;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const fail = (kind, message) => ({ ok: false, kind, message });
const maxT = (records) => Object.values(records).reduce((m, r) => (r.t > m ? r.t : m), '');
const put = (key, value) => (value === undefined ? removeKey(key) : writeKey(key, value));

let connecting = false;

/**
 * Enregistre les paramètres { repo, token } et connecte cet appareil (§ 5.5). Dépôt réduit à `propriétaire/nom`, jeton nettoyé (cas 37, 38) ; le jeton peut rester vide si un jeton
 * est déjà enregistré pour le même dépôt. Ordre : `check` (dépôt joignable, jeton valable, dépôt privé) ; copie de sécurité `sync-copy` ; `sync-conn` ; si le dépôt diffère de `sync.repo`
 * (ou sans état `sync`) : `meta`, `rev`, `dirty` réinitialisés, `deviceId` gardé ; `pull` ; contrôles de format (mise à niveau si le dépôt est plus ancien) ; horodatage de tout le local ;
 * réconciliation (le dépôt l'emporte) ; application à l'état ; `push` si besoin (`conflict` : reprise depuis `pull`, MAX_CONFLICT_RETRIES fois au plus, cas 26) ; bilan (toast) ; moteur.
 * Le marqueur `sync.connecting` reste posé jusqu'au bilan : une page fermée entre-temps ne démarre aucun cycle (`state.sync.interrupted`), et la connexion suivante au même dépôt reprend la première connexion en gardant la copie d'origine.
 * Même dépôt que `sync.repo` : ni copie ni réconciliation, la fusion normale reprend (cas 30). Un échec avant toute application rend le stockage et l'état exactement comme avant
 * (clés `sync-copy`, `sync-conn` et `sync` remises) ; après l'application, il laisse l'état connecté avec `dirty` : le moteur renvoie les modifications et signale l'erreur.
 * `deps` (tests) : `provider`, `now`, et ceux de `startSync`. Résultat : `{ ok: true, first, report, pending? }` ou `{ ok: false, kind, message }`.
 */
export async function connectSync(input = {}, deps = {}) {
  if (connecting) return fail('busy', 'Une connexion est déjà en cours.');
  connecting = true;
  try { return await connect(input, deps); } finally { connecting = false; }
}

async function connect({ repo, token }, deps) {
  const now = deps.now ?? (() => Date.now());
  const name = normalizeRepo(repo);
  if (!name) return fail('invalid', 'Dépôt invalide : saisis « propriétaire/nom-du-dépôt ».');
  const known = readConn();
  const secret = cleanToken(token) || (known?.repo === name ? known.token : '');
  if (!secret) return fail('invalid', "Jeton d'accès manquant : colle le jeton créé pour ce dépôt.");
  if (!storageAvailable || !state.ready) return fail('storage', 'Le stockage du navigateur est indisponible : la synchronisation est désactivée.');
  if (state.sync.otherTab) return fail('othertab', 'Synchronisation active dans un autre onglet : connecte-toi depuis cet onglet.');

  const saved = readKey('sync', undefined);
  const resume = isObj(saved) && saved.repo === name && saved.connecting === true; // première connexion interrompue (page fermée avant son bilan) : on la reprend
  const first = resume || !(isObj(saved) && saved.repo === name); // § 5.5 : dépôt différent, ou aucun état de synchronisation
  const deviceId = isObj(saved) && DEVICE_ID.test(saved.deviceId) ? saved.deviceId : newDeviceId();
  const provider = deps.provider ?? createProvider({ provider: 'github', repo: name, token: secret }, { fetch: (...args) => globalThis.fetch(...args), label: deviceId });
  const port = createPort();

  try { // 1. contrôles : rien n'est modifié en cas d'échec
    if ((await provider.check())?.isPrivate !== true) throw new SyncError('public', 'Dépôt public.');
  } catch (e) { return failOf(e, now); }

  const was = { 'sync-copy': readKey('sync-copy', undefined) };
  const wrote = new Set();
  const write = (key, value) => { const ok = writeKey(key, value); if (ok) wrote.add(key); return ok; };
  let wasActive = false;
  const abort = (result) => { // les clés écrites par cette connexion retrouvent leur valeur d'avant
    for (const key of wrote) put(key, was[key]);
    Object.assign(state.sync, storedInfo());
    if (wasActive) startSync(deps);
    return result;
  };

  const keepCopy = resume && isObj(readKey('sync-copy', null)); // la copie d'origine est la seule trace de l'état d'avant la fusion : jamais réécrite à la reprise
  if (first && !keepCopy && !write('sync-copy', { at: now(), user: port.snapshot() })) { // 2. copie de sécurité : sans elle, rien ne continue
    return fail('storage', "Impossible d'enregistrer la copie de sécurité (stockage plein) : connexion abandonnée, rien n'a changé.");
  }
  Object.assign(state.sync, storedInfo());
  wasActive = isSyncActive();
  if (wasActive) stopSync(); // le moteur écrit une dernière fois la clé `sync` : à relire ensuite
  was['sync-conn'] = readKey('sync-conn', undefined);
  was.sync = readKey('sync', undefined);

  if (!write('sync-conn', { provider: 'github', repo: name, token: secret })) return abort(fail('storage', "Impossible d'enregistrer les paramètres (stockage plein)."));
  if (!first) { startSync(deps); return { ok: true, first: false, report: null }; }
  const base = { v: 1, deviceId, repo: name, clock: isObj(saved?.clock) ? saved.clock : { wall: 0, cnt: 0 }, meta: {}, rev: null, dirty: false, lastSyncAt: null, connecting: true }; // `connecting` : marqueur effacé au bilan
  if (!write('sync', base)) return abort(fail('storage', "Impossible d'enregistrer l'état de synchronisation (stockage plein)."));

  const clock = createClock({ deviceId, now, state: base.clock });
  const total = { fetched: 0, sent: 0, replaced: new Set() };
  const original = new Map(); // empreinte des valeurs locales d'origine : celles de la copie de sécurité
  let applied = false;
  let session = null; // { meta, rev } cohérents avec l'état, une fois la première application faite
  let problem = null;
  let pushed = false;

  for (let attempt = 1; attempt <= MAX_CONFLICT_RETRIES && !pushed; attempt += 1) {
    let step;
    try { step = await pullRemote(provider, clock); } catch (e) { if (!applied) return abort(failOf(e, now)); problem = e; break; }
    if (step.remote) clock.recv(maxT(step.remote));
    const projection = toRecords(port.snapshot());
    const meta = {};
    stamp(meta, projection, clock); // tout le local reçoit un horodatage supérieur à tout ce que le dépôt contient
    const localRecords = toRecordMap(meta, projection);
    const out = reconcile({ localRecords, remoteRecords: step.remote, clock, isDefault });
    if (attempt === 1) for (const [key, rec] of Object.entries(localRecords)) if (!rec.x) original.set(key, fingerprint(rec.v));
    for (const key of out.report.replacedKeys) if (original.get(key) === fingerprint(localRecords[key].v)) total.replaced.add(key); // seules les valeurs d'origine sont dans la copie
    total.fetched += out.report.fetched;
    total.sent = out.report.sent;

    const partial = toPartial(projection, out.toApply);
    if (Object.keys(partial).length) { port.apply(partial); applied = true; }
    const after = toRecords(port.snapshot());
    const next = {};
    for (const [key, rec] of Object.entries(out.records)) {
      if (kindOf(key) === null) continue; // type de clé inconnu : reste dans le fichier, jamais dans `meta`
      if (rec.x) next[key] = { t: rec.t, x: 1 };
      else if (after.has(key)) next[key] = { t: rec.t, h: fingerprint(after.get(key)) };
    }
    session = { meta: next, rev: step.rev };
    if (!(out.pushNeeded || step.upgraded)) { pushed = true; break; }
    try {
      const res = await provider.push(identityCodec.encode(serialize(out.records, { dataFormat: FORMAT })), step.rev);
      session.rev = res?.rev ?? null;
      pushed = true;
    } catch (e) {
      if (e instanceof SyncError && e.kind === 'conflict' && attempt < MAX_CONFLICT_RETRIES) continue;
      if (!applied) return abort(failOf(e, now));
      problem = e; break;
    }
  }

  const dirty = !pushed; // l'état est appliqué mais pas envoyé : le moteur reprend l'envoi
  const { connecting: _marker, ...settled } = base;
  write('sync', { ...settled, clock: clock.snapshot(), meta: session.meta, rev: session.rev, dirty, lastSyncAt: dirty ? null : now() });
  const report = { fetched: total.fetched, sent: total.sent, replaced: total.replaced.size, replacedKeys: [...total.replaced].sort() };
  toast(`Synchronisation activée : ${report.fetched} récupéré(s), ${report.sent} envoyé(s), ${report.replaced} remplacé(s) par la version du dépôt.${report.replaced > 0 ? ' La copie de sécurité est dans Synchronisation.' : ''}`);
  startSync(deps);
  return { ok: true, first: true, report, ...(dirty ? { pending: failOf(problem, now) } : {}) };
}

/** Se déconnecter (§ 5.6) : arrête le moteur et supprime `sync-conn` (jeton compris) ; les données, `sync` et `sync-copy` restent. */
export function disconnectSync() {
  stopSync();
  const ok = removeKey('sync-conn');
  Object.assign(state.sync, { repo: '', ...storedInfo() });
  if (ok) toast('Synchronisation désactivée : tes données restent sur cet appareil.');
  return ok ? { ok: true } : fail('storage', 'Impossible de supprimer le jeton de ce navigateur.');
}

/**
 * Restaure la copie de sécurité (§ 5.6, cas 40) : l'état utilisateur local devient la copie (revalidée comme au chargement) et le moteur le voit comme une modification de
 * l'utilisateur : les valeurs restaurées reçoivent de nouveaux `t`, les clés absentes de la copie deviennent des pierres tombales, le tout est envoyé aux autres appareils.
 */
export async function restoreSyncCopy() {
  const copy = readKey('sync-copy', null);
  if (!isObj(copy) || !isObj(copy.user)) return fail('nocopy', 'Aucune copie de sécurité à restaurer.');
  createPort().apply(sanitizeUser(copy.user), { notify: true });
  await nextTick();
  const res = await syncNow(); // null sans moteur : la restauration reste locale
  const sent = res?.status === 'idle';
  toast(sent ? 'Copie de sécurité restaurée et envoyée.' : 'Copie de sécurité restaurée.');
  return { ok: true, sent };
}
