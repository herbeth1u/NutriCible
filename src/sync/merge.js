// src/sync/merge.js — horodatage des changements locaux (stamp) et fusion d'enregistrements : le plus grand horodatage gagne, pierres tombales comprises.
// Entrées : `meta` (clé → { t, h } ou { t, x: 1 }), la projection (Map clé → valeur), une horloge de hlc.js, des dictionnaires clé → { t, v } ou { t, x: 1 }.
// Sorties : stamp, merge, liveValues, toRecordMap.

import { fingerprint, isDeletable } from './records.js';

const own = (obj, key) => (Object.hasOwn(obj, key) ? obj[key] : undefined);
const isTombstone = (rec) => Boolean(rec.x);

/**
 * Horodate les changements locaux : une clé nouvelle, revenue après une pierre tombale ou dont l'empreinte a changé reçoit un nouvel horodatage ;
 * une clé vivante de type « à suppression » absente de la projection devient une pierre tombale. Modifie `meta` ; renvoie les clés modifiées.
 */
export function stamp(meta, projection, clock) {
  const changed = [];
  for (const [key, value] of projection) {
    const h = fingerprint(value);
    const m = own(meta, key);
    if (!m || isTombstone(m) || m.h !== h) { meta[key] = { t: clock.tick(), h }; changed.push(key); }
  }
  for (const [key, m] of Object.entries(meta)) {
    if (isTombstone(m) || projection.has(key) || !isDeletable(key)) continue;
    meta[key] = { t: clock.tick(), x: 1 };
    changed.push(key);
  }
  return changed;
}

/**
 * Fusion de deux dictionnaires clé → enregistrement : par clé, le plus grand `t` gagne (les horodatages se comparent comme des chaînes).
 * Commutative, associative, idempotente ; ne modifie pas ses entrées. Les clés de type inconnu sont conservées telles quelles.
 */
export function merge(local, distant) {
  const out = new Map(Object.entries(local));
  for (const [key, rd] of Object.entries(distant)) {
    const rl = out.get(key);
    if (rl === undefined || rd.t > rl.t) out.set(key, rd);
  }
  return Object.fromEntries(out);
}

/** Valeurs des enregistrements vivants : `Map` clé → valeur (types inconnus compris ; `fromRecords` les ignore). */
export const liveValues = (records) => new Map(Object.entries(records).filter(([, r]) => !isTombstone(r) && 'v' in r).map(([key, r]) => [key, r.v]));

/**
 * Enregistrements à écrire : joint la valeur de la projection aux clés vivantes de `meta`, garde les pierres tombales. Une clé vivante absente de
 * la projection (type inconnu de cette version) n'a pas de valeur ici : elle vient du fichier distant, par `merge`.
 */
export function toRecordMap(meta, projection) {
  const out = new Map();
  for (const [key, m] of Object.entries(meta)) {
    if (isTombstone(m)) out.set(key, { t: m.t, x: 1 });
    else if (projection.has(key)) out.set(key, { t: m.t, v: projection.get(key) });
  }
  return Object.fromEntries(out);
}
