// src/variants/bulk.js — substitution en masse : une variante par repas distinct (planBulk), sa construction pour un repas (variantOf), les échanges à appliquer au planning (bulkSwaps).
// Entrées : contexte du Planificateur (+ `foodIdx`), planning lu (`viewPlan`), repas résolus, aliment remplacé, nouvel aliment, base d'équivalence (src/substitute.js).
// Sorties : planBulk, variantOf, bulkSwaps, draftOf. Pur : aucun DOM, aucun store (le magasin crée les repas, `applyBulk` de src/planner/ remplace dans le planning).

import { equivalentQty, DEFAULT_BASIS, findIdenticalMeal, roundQty, substituteItems } from '../substitute.js';
import { foodUsage } from '../planner.js';
import { uniqueName, variantName } from './name.js';

/** Brouillon d'un repas résolu (hors nom) : id absent, tags manuels, ingrédients et ingrédients internes. `duplicateDraft` (store) lui ajoute son nom. */
export function draftOf(m) {
  return {
    id: null, name: m.name, category: m.category, tags: [...m.manualTags],
    time: m.time, notes: m.notes, prep: m.prep, variant: m.variant,
    items: m.lines.filter((l) => l.kind === 'food').map((l) => [l.id, l.qty]),
    internal: m.lines.filter((l) => l.kind === 'internal').map((l) => [l.id, l.qty]),
  };
}

/** Note automatique d'une variante (3.5). */
const noteOf = (meal, oldFood, newFood) => `Variante de « ${meal.name} » : ${oldFood.name} remplacé par ${newFood.name}. La préparation décrit le repas d'origine : adapte-la si besoin.`;

/**
 * La variante d'un repas dont certaines lignes d'aliment prennent `newFoodId` : une seule façon de la composer et de la nommer, pour la substitution
 * en masse (toutes les lignes de l'aliment) comme pour celle d'un repas isolé (la seule ligne choisie).
 * @param {object} meal repas résolu (recette) @param {{foodIndex:number, qty:number}[]} lines rang parmi les lignes d'aliment, nouvelle quantité (état de référence)
 * @param {{foodIdx:Map, config:object, meals:object[]}} ctx @param {string[]} [taken] noms déjà pris en plus de ceux des repas (variantes de l'aperçu)
 * @returns {{draft:object, name:string, rule:number, fallback:boolean, status:'ok'|'deja-present', twin:object|null, oldFoodId:string, newFoodId:string}}
 */
export function variantOf(meal, lines, newFoodId, ctx, taken = []) {
  const foodLines = meal.lines.filter((l) => l.kind === 'food');
  const oldLine = foodLines[lines[0].foodIndex];
  const oldFood = oldLine.food;
  const newFood = ctx.foodIdx.get(newFoodId);
  const draft = draftOf(meal);
  for (const { foodIndex, qty } of lines) draft.items = substituteItems(draft.items, foodIndex, newFoodId, qty);
  const { name: auto, rule, fallback } = variantName(meal.name, oldFood, newFood, ctx.config.variants);
  draft.name = uniqueName(auto, [...ctx.meals.map((m) => m.name), ...taken]);
  draft.notes = noteOf(meal, oldFood, newFood);
  draft.variant = '';
  const status = foodLines.some((l) => l.id === newFoodId) ? 'deja-present' : 'ok';
  return { draft, name: draft.name, rule, fallback, status, twin: findIdenticalMeal(draft, ctx.meals), oldFoodId: oldFood.id, newFoodId };
}

/**
 * Les variantes à créer pour remplacer `foodId` par `newFoodId` dans toute la semaine : une par repas distinct (ordre de première occurrence),
 * réutilisée pour toutes ses occurrences. Quantités à la portion ×1 de la recette, dans l'état de référence de chaque aliment.
 * Statuts : `ok` (cochée), `deja-present` (le repas contient déjà le nouvel aliment : décochée, activable), `impossible` (équivalence nulle : décochée, non cochable).
 * `reuseId` : une variante identique existe déjà (aucun repas créé) ; son nom est alors celui de ce repas.
 * @returns {{variants: object[]}}
 */
export function planBulk({ ctx, view, meals, foodId, newFoodId, basis = DEFAULT_BASIS }) {
  const base = ctx.foodIdx.get(foodId);
  const nouveau = ctx.foodIdx.get(newFoodId);
  if (!base || !nouveau || foodId === newFoodId) return { variants: [] };
  const byId = new Map(meals.map((m) => [m.id, m]));
  const distinct = new Map(); // idRepas → occurrences, dans l'ordre de première occurrence
  for (const r of foodUsage(view.days, foodId)) {
    if (!distinct.has(r.mealId)) distinct.set(r.mealId, []);
    distinct.get(r.mealId).push({ dayIndex: r.dayIndex, mealIndex: r.mealIndex });
  }
  const full = { ...ctx, meals };
  const taken = []; // noms des variantes à créer déjà calculées dans cet aperçu
  const variants = [];
  for (const [mealId, occurrences] of distinct) {
    const M = byId.get(mealId);
    if (!M) continue;
    const lines = [];
    let foodIndex = 0;
    M.lines.forEach((l, line) => {
      const rank = l.kind === 'food' ? foodIndex++ : null;
      if (l.kind !== 'food' || l.id !== foodId) return;
      const q = equivalentQty(base, l.qty, nouveau, basis);
      lines.push({ line, foodIndex: rank, oldQty: l.qty, newQty: q === null ? null : roundQty(q), newFoodId });
    });
    const common = { key: mealId, sourceMealId: mealId, sourceName: M.name, foodId, newFoodId, occurrences, lines };
    if (lines.some((l) => l.newQty === null)) {
      variants.push({ ...common, draft: { ...draftOf(M), name: '' }, name: '', nameRule: null, nameFallback: false, reuseId: null, status: 'impossible', checked: false });
      continue;
    }
    const v = variantOf(M, lines.map((l) => ({ foodIndex: l.foodIndex, qty: l.newQty })), newFoodId, full, taken);
    const name = v.twin ? v.twin.name : v.name;
    if (!v.twin) taken.push(name);
    variants.push({ ...common, draft: { ...v.draft, name }, name, nameRule: v.rule, nameFallback: v.fallback, reuseId: v.twin?.id ?? null, status: v.status, checked: v.status === 'ok' });
  }
  return { variants };
}

/**
 * Échanges à appliquer au planning : pour chaque variante cochée (et possible), le repas d'origine, le repas qui le remplace (`idOf(variante)`,
 * le repas créé ou réutilisé ; rien si `idOf` ne rend rien), les lignes substituées et les occurrences à remplacer.
 * @returns {{fromMealId:string, toMealId:string, lines:{line:number, oldQty:number, newQty:number, newFoodId:string}[], occurrences:{dayIndex:number, mealIndex:number}[]}[]}
 */
export function bulkSwaps(variants, idOf) {
  const out = [];
  for (const v of variants) {
    const toMealId = v.checked && v.status !== 'impossible' ? idOf(v) : null;
    if (!toMealId) continue;
    out.push({ fromMealId: v.sourceMealId, toMealId, lines: v.lines.map(({ line, oldQty, newQty, newFoodId }) => ({ line, oldQty, newQty, newFoodId })), occurrences: v.occurrences.map((o) => ({ ...o })) });
  }
  return out;
}
