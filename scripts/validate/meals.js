// scripts/validate/meals.js : repas du recueil (identifiants, noms, catégories, contextes, tags, lignes d'aliments, cheat meal).
// Entrées : meals, les listes de config.json, les identifiants d'aliments et d'ingrédients internes, le collecteur d'erreurs.
// Sorties : checkMeals, qui rend la liste et les identifiants des repas.
import { MACROS, STORED_TOTAL_KEYS, SLUG, isNum } from './values.js';

/** @returns {{mealList, mealIds}} */
export function checkMeals({ meals }, { cats, ctxs, mtags, foodIds, internalIds }, { err }) {
  // --- repas
  const mealList = meals.meals ?? [];
  const mealIds = new Set();
  const mealNames = new Set();
  for (const m of mealList) {
    const where = `repas « ${m.id} »`;
    if (!SLUG.test(m.id)) err(`${where} : identifiant invalide`);
    if (mealIds.has(m.id)) err(`${where} : identifiant en double`);
    mealIds.add(m.id);
    const nk = String(m.name ?? '').trim().toLowerCase();
    if (!nk) err(`${where} : nom manquant`);
    if (mealNames.has(nk)) err(`${where} : nom « ${m.name} » en double`);
    mealNames.add(nk);
    if (!cats.includes(m.category)) err(`${where} : catégorie « ${m.category} » inconnue`);
    if (!Array.isArray(m.contexts) || !m.contexts.length) err(`${where} : au moins un contexte attendu`);
    for (const c of m.contexts ?? []) if (!ctxs.includes(c)) err(`${where} : contexte « ${c} » inconnu`);
    for (const t of m.tags ?? []) if (!mtags.includes(t)) err(`${where} : tag manuel « ${t} » inconnu`);
    for (const k of STORED_TOTAL_KEYS) if (k in m) err(`${where} : total stocké interdit (« ${k} ») : tout est calculé à la volée`);
    if (m.time !== undefined && (!isNum(m.time) || m.time < 0)) err(`${where} : temps invalide`);
    if (typeof m.prep !== 'string' || !m.prep.trim()) err(`${where} : préparation manquante`);
    if (typeof m.variant !== 'string' || !m.variant.trim()) err(`${where} : variante manquante`);
    if (m.cheat) {
      for (const k of MACROS) if (!isNum(m.cheat[k]) || m.cheat[k] < 0) err(`${where} : bloc cheat meal, ${k} invalide`);
      if (m.items?.length || m.internal?.length) err(`${where} : un cheat meal est un bloc unique, sans aliments de la table`);
    } else if (!m.items?.length && !m.internal?.length) err(`${where} : aucun aliment`);
    for (const [id, g] of m.items ?? []) {
      if (!foodIds.has(id)) err(`${where} : aliment « ${id} » inconnu`);
      if (!isNum(g) || g <= 0) err(`${where} : quantité invalide pour « ${id} »`);
    }
    for (const [id, g] of m.internal ?? []) {
      if (!internalIds.has(id)) err(`${where} : ingrédient interne « ${id} » inconnu`);
      if (!isNum(g) || g <= 0) err(`${where} : quantité invalide pour « ${id} »`);
    }
  }
  return { mealList, mealIds };
}
