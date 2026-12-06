// src/sync/first-connection.js — réconciliation de la première connexion (étapes 3 et 4) : union des enregistrements, le dépôt l'emporte en cas de désaccord, bilan.
// Entrées : `localRecords` et `remoteRecords` (clé → { t, v } ou { t, x: 1 } ; `Map` ou objet ; `remoteRecords` null si le fichier est absent), l'horloge de hlc.js, `isDefault(clé, valeur)`.
// Sorties : reconcile → { records, toApply, report, pushNeeded } ; toPartial(projection, toApply) → champs de l'état à écrire ; aucun accès au store, au réseau ni au stockage.

import { fingerprint, fromRecords, isDeletable, kindOf } from './records.js';

/** Champ de l'état utilisateur qui porte chaque type d'enregistrement (le même qu'au cycle normal, `cycle.js`). */
const FIELD = { profile: 'profile', week: 'week', day: 'day', plan: 'plan', meal: 'meals', food: 'foods', edit: 'foodEdits', del: 'deletedFoods', repl: 'replacements' };

const entries = (records) => (records instanceof Map ? [...records] : Object.entries(records ?? {}));
const maxT = (map) => [...map.values()].reduce((m, r) => (r.t > m ? r.t : m), '');
const isSingleton = (key) => kindOf(key) !== null && !isDeletable(key);

/**
 * Fusionne l'état local et le fichier distant, clé par clé, en « dépôt prioritaire » (étape 4 de la première connexion) :
 * - clé seulement locale : conservée (union) ; seulement distante : prise (tombale comprise) ; des deux côtés avec la même empreinte : l'enregistrement distant ;
 * - des deux côtés avec des empreintes différentes : le distant gagne, quel que soit `t` ; exception : si la valeur distante d'un singleton est sa valeur par défaut
 *   et que la locale ne l'est pas, le local gagne (un appareil jamais renseigné n'efface pas un profil rempli) ; son horodatage dépasse alors celui du distant ;
 * - un type de clé inconnu de cette version est conservé tel quel et jamais appliqué ; une pierre tombale distante sur un singleton est ignorée.
 * `isDefault(clé, valeur)` : vrai pour la valeur par défaut d'un singleton. Les clés sont parcourues dans l'ordre alphabétique : le résultat ne dépend pas de l'ordre d'énumération.
 * Renvoie `records` (le dictionnaire fusionné, à écrire dans le fichier), `toApply` (les enregistrements distants qui changent l'état local), `pushNeeded` (le fusionné
 * diffère du fichier distant ; toujours vrai si le fichier est absent) et `report` : `fetched` (éléments pris au dépôt), `sent` (éléments qu'il n'avait pas),
 * `replaced` et `replacedKeys` (valeurs locales renseignées remplacées par celles du dépôt : toutes figurent dans la copie de sécurité).
 */
export function reconcile({ localRecords, remoteRecords, clock, isDefault }) {
  const local = new Map(entries(localRecords));
  const remote = remoteRecords === null || remoteRecords === undefined ? null : new Map(entries(remoteRecords));
  if (remote) clock.recv(maxT(remote));
  const records = {};
  const toApply = {};
  const replacedKeys = [];
  let fetched = 0;
  let sent = 0;
  /** Un enregistrement vivant d'un type connu qui porte une information de l'utilisateur (un singleton à sa valeur par défaut n'en porte pas). */
  const counts = (key, rec) => Boolean(rec) && !rec.x && kindOf(key) !== null && !(isSingleton(key) && isDefault(key, rec.v));
  const apply = (key, rec) => { if (kindOf(key) !== null) toApply[key] = rec; };

  for (const key of [...new Set([...local.keys(), ...(remote?.keys() ?? [])])].sort()) {
    const l = local.get(key);
    const r = remote?.get(key);
    if (!r) { records[key] = l; if (counts(key, l)) sent += 1; continue; }
    if (!l) { records[key] = r; if (!r.x) apply(key, r); if (counts(key, r)) fetched += 1; continue; }
    if (r.x && !isDeletable(key)) { records[key] = l; if (counts(key, l)) sent += 1; continue; }
    if (!l.x && !r.x && fingerprint(l.v) === fingerprint(r.v)) { records[key] = r; continue; }
    if (isSingleton(key)) {
      const localBlank = !counts(key, l);
      const remoteBlank = !counts(key, r);
      if (localBlank && remoteBlank) { records[key] = r; continue; }
      if (remoteBlank) { records[key] = l.t > r.t ? l : { t: clock.tick(), v: l.v }; sent += 1; continue; }
    }
    records[key] = r; // le dépôt l'emporte
    if (!(l.x && r.x)) apply(key, r);
    if (counts(key, l)) replacedKeys.push(key);
    else if (counts(key, r)) fetched += 1;
  }
  const pushNeeded = remote === null || Object.entries(records).some(([key, rec]) => rec.t !== remote.get(key)?.t);
  return { records, toApply, report: { fetched, sent, replaced: replacedKeys.length, replacedKeys }, pushNeeded };
}

/**
 * Champs de l'état utilisateur à écrire pour appliquer `toApply` (clé → enregistrement distant) à la projection locale (`Map` clé → valeur) : un champ de premier niveau
 * est entièrement recalculé (`fromRecords`), les autres ne sont pas touchés. Aucune valeur n'est assainie ici : le port du store le fait.
 */
export function toPartial(projection, toApply) {
  const next = new Map(projection);
  const fields = new Set();
  for (const [key, rec] of entries(toApply)) {
    const kind = kindOf(key);
    if (kind === null) continue;
    if (rec.x) next.delete(key); else next.set(key, structuredClone(rec.v));
    fields.add(FIELD[kind]);
  }
  const user = fromRecords(next);
  return Object.fromEntries([...fields].sort().map((field) => [field, user[field]]));
}
