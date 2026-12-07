// src/sync/cycle.js — un cycle de synchronisation : horodatage, lecture, fusion, application des valeurs distantes, envoi.
// Entrées : les dépendances du moteur `d` (provider, codec, clock, port, dataFormat, upgrade?, slot, alive, persist), l'état de session `s` (newSession) et `{ keepalive }`.
// Sorties : newSession, stampLocal (horodate sans réseau), runCycle (renvoie `{ outcome: 'ok' | 'blocked' | 'upgrade' }` ou lève une SyncError ; ni `state`, ni stockage, ni réseau en direct).

import { MAX_CONFLICT_RETRIES } from './config.js';
import { SyncError } from './errors.js';
import { parse, serialize } from './file.js';
import { commitMessage, describe } from './history.js';
import { merge, stamp, toRecordMap } from './merge.js';
import { fingerprint, fromRecords, isDeletable, kindOf, toRecords } from './records.js';

/** Champ de l'état utilisateur qui porte chaque type d'enregistrement. */
const FIELD = { profile: 'profile', week: 'week', day: 'day', plan: 'plan', meal: 'meals', food: 'foods', edit: 'foodEdits', del: 'deletedFoods', repl: 'replacements' };
/** Au-delà, une requête `keepalive` est refusée par les navigateurs. */
const KEEPALIVE_MAX_BYTES = 60_000;

/**
 * État de session du moteur, repris de la clé `sync` au démarrage : `meta` (clé → { t, h } ou { t, x: 1 }), `rev` (opaque), `dirty`.
 * En mémoire seulement : `remote` (enregistrements de la dernière lecture, pour conserver les types inconnus après un `304`), `unsent` (clés modifiées
 * ici et pas encore envoyées, pour compter les modifications remplacées), `rejected` (clé → `t` d'une valeur distante non appliquée), `gen` (compte les
 * modifications signalées : une modification faite pendant un cycle laisse `dirty` vrai), `replaced`, `privateOk` (dépôt vérifié privé).
 */
export const newSession = () => ({ meta: {}, rev: null, dirty: false, gen: 0, remote: null, unsent: new Set(), rejected: new Map(), replaced: 0, privateOk: false, rewrite: false });

const maxT = (records) => Object.values(records).reduce((m, r) => (r.t > m ? r.t : m), '');
const sameRecords = (a, b) => Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([key, r]) => r.t === b[key]?.t);
const differs = (meta, rec) => !meta || Boolean(meta.x) !== Boolean(rec.x) || (!rec.x && meta.h !== fingerprint(rec.v));

/** Horodate les modifications locales (état courant du port) ; renvoie la projection sur laquelle elles ont été horodatées. */
function restamp(d, s) {
  const proj = toRecords(d.port.snapshot());
  const changed = stamp(s.meta, proj, d.clock);
  for (const key of changed) s.unsent.add(key);
  if (changed.length) s.dirty = true;
  return proj;
}

/**
 * Horodate les modifications locales sans toucher au réseau. Le moteur l'appelle peu après chaque modification (même hors ligne) : l'horodatage est celui de la
 * modification et non celui de la reconnexion, de sorte qu'une édition faite hors ligne ne l'emporte pas sur une édition plus récente d'un autre appareil.
 */
export function stampLocal(d, s) { restamp(d, s); }

function readRemote(d, text) {
  let parsed;
  try { parsed = parse(d.codec.decode(text), { dataFormat: d.dataFormat }); } catch { throw new SyncError('format', 'Fichier distant illisible.'); }
  if (parsed.status === 'invalid') throw new SyncError('format', 'Fichier distant non reconnu.');
  return parsed;
}

/**
 * Écrit dans l'état les clés gagnées par le distant (étape 5 du cycle) : un seul appel `port.apply` avec les champs concernés, puis `meta` mis à l'horodatage
 * distant avec l'empreinte de ce que l'état contient réellement (pas d'écho, invariant 6). Un type de clé inconnu n'est jamais appliqué ; une valeur que
 * l'assainissement du port écarte n'est ni appliquée ni retirée du fichier (elle n'a plus d'entrée dans `meta`).
 */
function applyRemote(d, s, proj, local, remote, merged) {
  const next = new Map(proj);
  const touched = [];
  const fields = new Set();
  for (const [key, rec] of Object.entries(merged)) {
    if (remote[key]?.t !== rec.t || local[key]?.t === rec.t) continue; // gagné par le local, ou identique
    const kind = kindOf(key);
    if (kind === null || (rec.x && !isDeletable(key))) continue;
    const meta = s.meta[key];
    if (s.unsent.has(key) && differs(meta, rec)) s.replaced += 1;
    if (s.rejected.get(key) === rec.t) continue;
    if (!rec.x && meta && !meta.x && meta.h === fingerprint(rec.v)) { s.meta[key] = { t: rec.t, h: meta.h }; continue; }
    if (rec.x && !proj.has(key)) { s.meta[key] = { t: rec.t, x: 1 }; continue; }
    if (rec.x) next.delete(key); else next.set(key, structuredClone(rec.v));
    touched.push([key, rec]);
    fields.add(FIELD[kind]);
  }
  if (!touched.length) return;
  const user = fromRecords(next);
  d.port.apply(Object.fromEntries([...fields].map((field) => [field, user[field]])));
  const after = toRecords(d.port.snapshot());
  for (const [key, rec] of touched) {
    if (rec.x) s.meta[key] = { t: rec.t, x: 1 };
    else if (after.has(key)) s.meta[key] = { t: rec.t, h: fingerprint(after.get(key)) };
    else { delete s.meta[key]; s.rejected.set(key, rec.t); }
  }
  d.persist(); // l'état et `meta` changent ensemble : une fermeture de page ne doit pas renvoyer l'écho
}

/**
 * Un cycle, au plus MAX_CONFLICT_RETRIES tentatives lecture → fusion → envoi sur conflit. Toute requête passe par `d.slot('read' | 'write')`
 * (plafond) et `d.alive()` est appelé après chaque attente. Les modifications faites pendant la lecture sont horodatées après `recv` : leur `t`
 * dépasse tout ce qui a été lu. Aucun envoi sans lecture réussie ni dépôt vérifié privé (invariant 9) ; `blocked` n'écrit rien ; `upgrade` (sans `d.upgrade`) non plus ; avec `d.upgrade(records, fromFormat)`, le dépôt d'un ancien format est migré puis réécrit.
 * Envoi `keepalive` (fermeture de page) seulement si le texte pèse au plus 60 000 octets : l'option est passée en 3ᵉ argument de `provider.push`, avec le `message` de commit (différence entre le fichier lu et le fichier écrit).
 */
export async function runCycle(d, s, { keepalive = false } = {}) {
  restamp(d, s);
  if (s.dirty) d.persist(); // les horodatages sont écrits avant tout réseau : la page peut se fermer pendant le cycle
  for (let attempt = 1; attempt <= MAX_CONFLICT_RETRIES; attempt += 1) {
    const toSend = s.dirty || s.unsent.size > 0;
    await d.slot('read');
    const res = await d.provider.pull(s.remote || !toSend ? s.rev : null); // sans copie du distant, un envoi demande une lecture complète
    d.alive();
    let remote;
    if (res.status === 'unchanged') {
      if (!s.remote && toSend) throw new SyncError('server', 'Réponse de lecture inattendue.');
      if (!s.remote) return { outcome: 'ok' }; // rien à envoyer et rien de nouveau
      remote = s.remote;
    } else if (res.status === 'empty') {
      remote = {};
      s.rev = null;
    } else if (res.status === 'ok') {
      const parsed = readRemote(d, res.text);
      if (parsed.status === 'blocked' || (parsed.status === 'upgrade' && !d.upgrade)) return { outcome: parsed.status }; // aucune écriture
      if (parsed.status === 'upgrade') {
        if (!s.privateOk) throw new SyncError('public', 'Dépôt non vérifié privé : aucune écriture.');
        try { remote = d.upgrade(parsed.records, parsed.dataFormat); } catch { throw new SyncError('format', 'Mise à niveau du fichier distant impossible.'); } // migré en mémoire, réécrit plus bas
        s.rewrite = true;
      } else remote = parsed.records;
      s.rev = res.rev ?? null;
    } else throw new SyncError('server', 'Réponse de lecture inattendue.');
    s.remote = remote;
    d.clock.recv(maxT(remote));
    const proj = restamp(d, s);
    const genStamp = s.gen;
    const local = toRecordMap(s.meta, proj);
    const merged = merge(local, remote);
    applyRemote(d, s, proj, local, remote, merged);
    if (sameRecords(merged, remote) && !s.rewrite) { s.unsent.clear(); s.dirty = s.gen !== genStamp; return { outcome: 'ok' }; }
    if (!s.privateOk) throw new SyncError('public', 'Dépôt non vérifié privé : aucune écriture.');
    const text = d.codec.encode(serialize(merged, { dataFormat: d.dataFormat }));
    // Message de commit : calculé sur le seul fichier lu et le fichier à écrire (aucune requête de plus) ; sur conflit, la boucle relit et le recalcule.
    const message = commitMessage(describe(remote, merged).map((change) => change.text), { migratedTo: s.rewrite ? d.dataFormat : null, first: !Object.values(remote).some((r) => !r.x) });
    await d.slot('write');
    let out;
    try {
      out = keepalive && new TextEncoder().encode(text).length <= KEEPALIVE_MAX_BYTES ? await d.provider.push(text, s.rev, { keepalive: true, message }) : await d.provider.push(text, s.rev, { message });
    } catch (e) {
      d.alive();
      if (e instanceof SyncError && e.kind === 'conflict') continue;
      throw e;
    }
    d.alive();
    s.rev = out?.rev ?? null;
    s.remote = merged;
    s.rewrite = false;
    s.unsent.clear();
    s.dirty = s.gen !== genStamp;
    return { outcome: 'ok' };
  }
  throw new SyncError('conflict', 'Conflit répété avec un autre appareil.');
}
