// src/sync/restore.js — restauration par catégories : quelles clés appartiennent à quelle catégorie, aperçu de ce que changerait une restauration, état utilisateur restauré.
// Entrées : l'état utilisateur { profile, meals, foods, foodEdits, deletedFoods, replacements, week, day, plan } et les enregistrements d'une version (clé → { t, v } ou { t, x: 1 }).
// Sorties : CATEGORIES, categoryOf, recordsOfUser, restoreKeys, diffCategories.

import { describe } from './history.js';
import { fromRecords, isDeletable, kindOf, toRecords } from './records.js';

/** Catégories restaurées d'un bloc, dans l'ordre d'affichage. */
export const CATEGORIES = Object.freeze([
  { id: 'plan', label: 'Planning de la semaine' },
  { id: 'week', label: 'Semaine type' },
  { id: 'day', label: '« Ma journée »' },
  { id: 'profile', label: 'Profil' },
  { id: 'meals', label: 'Repas perso' },
  { id: 'foods', label: 'Aliments perso' },
  { id: 'recueil', label: 'Modifications du recueil' },
].map((c) => Object.freeze(c)));

const BY_KIND = { plan: 'plan', week: 'week', day: 'day', profile: 'profile', meal: 'meals', food: 'foods', edit: 'recueil', del: 'recueil', repl: 'recueil' };

/** Identifiant de la catégorie d'une clé, ou null pour un type de clé inconnu (jamais restauré). */
export const categoryOf = (key) => BY_KIND[kindOf(key)] ?? null;

/** Projection d'un état utilisateur en dictionnaire clé → { v } (toutes les valeurs sont vivantes), même forme que les enregistrements d'une version. */
export const recordsOfUser = (user) => Object.fromEntries([...toRecords(user)].map(([key, v]) => [key, { v }]));

const isLive = (rec) => rec !== null && typeof rec === 'object' && !rec.x && 'v' in rec;

/**
 * État utilisateur complet après restauration des catégories `ids` à leurs valeurs de la version ; les autres clés ne bougent pas.
 * Un singleton prend la valeur de la version si elle y est vivante (même `null`), sinon reste inchangé ; une clé à suppression est écrite si elle est
 * vivante dans la version, sinon supprimée de l'état. Lève `RangeError` pour un identifiant de catégorie inconnu.
 */
export function restoreKeys(user, versionRecords, ids) {
  const wanted = new Set(Array.isArray(ids) ? ids : []);
  for (const id of wanted) if (!CATEGORIES.some((c) => c.id === id)) throw new RangeError(`restoreKeys : catégorie inconnue « ${String(id)} »`);
  const records = toRecords(user);
  const version = versionRecords ?? {};
  const live = new Set(Object.keys(version).filter((key) => isLive(version[key])));
  for (const key of new Set([...records.keys(), ...live])) {
    if (!wanted.has(categoryOf(key))) continue;
    if (live.has(key)) records.set(key, structuredClone(version[key].v));
    else if (isDeletable(key)) records.delete(key);
  }
  return fromRecords(records);
}

/**
 * Pour chaque catégorie, ce que changerait sa restauration : [{ id, label, differs, count, lines }]. `lines` = [{ key, text }] (libellés de `describe`
 * du présent vers la version), `count` = nombre de clés distinctes concernées. Calculé par `restoreKeys` : l'aperçu et le résultat ne divergent pas.
 */
export function diffCategories(user, versionRecords) {
  const current = recordsOfUser(user);
  return CATEGORIES.map(({ id, label }) => {
    const lines = describe(current, recordsOfUser(restoreKeys(user, versionRecords, [id]))).filter((line) => categoryOf(line.key) === id);
    return { id, label, differs: lines.length > 0, count: new Set(lines.map((line) => line.key)).size, lines };
  });
}
