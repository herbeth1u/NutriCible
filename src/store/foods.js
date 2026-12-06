// src/store/foods.js — aliments perso : noms, ajout, modification (perso ou recueil), réinitialisation, suppression, restauration.
// Entrées : state.user (foods, foodEdits, deletedFoods, replacements, meals), l'index des aliments et les repas résolus (derived.js).
// Sorties : foodNames, addFood, updateFood, resetFood, resetAllFoodEdits, mealsUsing, deleteFood, restoreFood, cleanNum.

import * as C from '../calc.js';
import { EDIT_KEYS } from './format/sanitize.js';
import { uid } from './ids.js';
import { isValidMonths } from '../season.js';
import { state } from './state.js';
import { foodIdx, foods, meals } from './derived.js';

export const foodNames = (exceptId) => foods.value.filter((f) => f.id !== exceptId).map((f) => f.name);

// ------------------------------------------------------------------ aliments
export const cleanNum = (v) => (Number.isFinite(+v) && +v >= 0 ? +v : 0);

export function addFood(def) {
  const food = { id: uid('food'), ...def, per100: C.normPer100(def.per100) };
  for (const k of Object.keys(food)) if (food[k] === null || food[k] === undefined || food[k] === '') delete food[k];
  if (!isValidMonths(food.months)) delete food.months; // jamais null, ni tableau vide, ni fenêtre invalide
  state.user.foods.push(food);
  return food.id;
}

/** Modifie un aliment : perso = remplacement direct ; recueil = modification stockée à part (réinitialisable). */
export function updateFood(id, next) {
  const f = foodIdx.value.get(id);
  if (!f) return;
  if (f.origin === 'perso') {
    const i = state.user.foods.findIndex((x) => x.id === id);
    const merged = { ...state.user.foods[i], ...next, per100: C.normPer100(next.per100 ?? f.per100) };
    for (const k of Object.keys(merged)) if (merged[k] === null || merged[k] === undefined || merged[k] === '') delete merged[k];
    if (!isValidMonths(merged.months)) delete merged.months;
    state.user.foods.splice(i, 1, merged);
    return;
  }
  const base = state.base.foods.find((x) => x.id === id);
  const patch = {};
  for (const k of EDIT_KEYS) {
    if (!(k in next)) continue;
    const ref = k === 'per100' ? f.original : base[k];
    if (JSON.stringify(next[k] ?? null) !== JSON.stringify(ref ?? null)) patch[k] = k === 'per100' ? C.normPer100(next[k]) : next[k];
  }
  if (Object.keys(patch).length) state.user.foodEdits[id] = patch; else delete state.user.foodEdits[id];
}

export function resetFood(id) { delete state.user.foodEdits[id]; }
export function resetAllFoodEdits() { state.user.foodEdits = {}; }

export const mealsUsing = (foodId) => meals.value.filter((m) => m.lines.some((l) => l.kind === 'food' && l.id === foodId));

/** mode : 'delete' (les repas concernés deviennent « Incomplet ») ou 'replace' (par l'aliment `by`, même quantité). */
export function deleteFood(id, mode = 'delete', by = null) {
  const affected = mealsUsing(id);
  if (mode === 'replace' && by) {
    for (const m of affected) {
      if (m.origin === 'perso') {
        const i = state.user.meals.findIndex((x) => x.id === m.id);
        state.user.meals[i] = { ...state.user.meals[i], items: state.user.meals[i].items.map(([fid, g]) => [fid === id ? by : fid, g]) };
      } else state.user.replacements[m.id] = { ...(state.user.replacements[m.id] ?? {}), [id]: by };
    }
  }
  if (foodIdx.value.get(id)?.origin === 'perso') state.user.foods = state.user.foods.filter((f) => f.id !== id);
  else if (!state.user.deletedFoods.includes(id)) state.user.deletedFoods.push(id);
  delete state.user.foodEdits[id];
}

export function restoreFood(id) {
  state.user.deletedFoods = state.user.deletedFoods.filter((x) => x !== id);
  for (const [mealId, map] of Object.entries(state.user.replacements)) {
    if (id in map) { delete map[id]; if (!Object.keys(map).length) delete state.user.replacements[mealId]; }
  }
}
