// src/calc/food-index.js — index des aliments visibles (recueil, perso, modifications), aliments composés, contrôle des kcal, unicité des noms.
// Entrées : aliments du recueil et perso, ingrédients internes, modifications et suppressions ; config pour le contrôle des kcal.
// Sorties : recipePer100, buildFoodIndex, kcalWarning, nameTaken.

import { normalize } from './format.js';
import { isConvertible } from './cooking-states.js';
import { add, normPer100, scale, zero } from './macros.js';

// ---------------------------------------------------------------- aliments composés et index
/** Valeurs pour 100 g de produit fini = somme des ingrédients de la recette (recipe : [[id, g], ...]). */
export function recipePer100(recipe, lookup) {
  let m = zero();
  for (const [id, g] of recipe) {
    const p = lookup(id);
    if (p) m = add(m, scale(p, g / 100));
  }
  return m;
}

/**
 * Construit l'index des aliments visibles (Map id → aliment résolu).
 * - foods : aliments du recueil ; perso : aliments perso ; edits : modifications des aliments du recueil
 * - deleted : identifiants d'aliments du recueil supprimés
 * Un aliment composé calcule ses valeurs depuis sa recette ; une modification manuelle crée une surcharge
 * réinitialisable (retour au calcul = suppression de l'entrée dans edits).
 */
export function buildFoodIndex({ foods = [], internal = [], perso = [], edits = {}, deleted = [] }) {
  const internalIdx = new Map(internal.map((i) => [i.id, normPer100(i.per100)]));
  const del = new Set(deleted);
  const entries = [
    ...foods.filter((f) => !del.has(f.id)).map((def) => ({ def, origin: 'recueil' })),
    ...perso.map((def) => ({ def, origin: 'perso' })),
  ];
  const out = new Map();
  const resolve = (def, origin, calc) => {
    const e = origin === 'recueil' ? edits[def.id] : undefined;
    const modified = !!e && Object.keys(e).length > 0;
    const merged = { state: 'tel quel', unit: 'g', ...def, ...(modified ? e : {}) };
    delete merged.per100;
    const original = normPer100(calc ?? def.per100);
    const per100 = normPer100(modified && e.per100 ? e.per100 : original);
    const food = { ...merged, per100, original, calcPer100: calc ?? null, origin, composed: !!calc, modified };
    food.convertible = isConvertible(food);
    return food;
  };
  for (const { def, origin } of entries) if (!Array.isArray(def.recipe)) out.set(def.id, resolve(def, origin));
  for (const { def, origin } of entries) {
    if (!Array.isArray(def.recipe)) continue;
    const calc = recipePer100(def.recipe, (id) => internalIdx.get(id) ?? out.get(id)?.per100);
    out.set(def.id, resolve(def, origin, calc));
  }
  return out;
}

/** Avertissement non bloquant : les kcal s'écartent de plus de 15 % de ce que laissent attendre les macros. */
export function kcalWarning(per100, config, food) {
  if (food?.ignoreKcalWarning) return null;
  const k = config?.calc?.kcalPerGram ?? { protein: 4, carbs: 4, fat: 9, fiber: 2 };
  const expected = per100.protein * k.protein + per100.carbs * k.carbs + per100.fat * k.fat + per100.fiber * k.fiber;
  const diff = per100.kcal - expected;
  if (Math.abs(diff) <= 5) return null;
  const rel = Math.abs(diff) / Math.max(expected, 1);
  return rel > (config?.calc?.kcalWarningRatio ?? 0.15) ? { expected: Math.round(expected), diff: Math.round(diff), rel } : null;
}

export const nameTaken = (name, names, exceptName) => {
  const n = normalize(name);
  return names.some((x) => normalize(x) === n && normalize(x) !== normalize(exceptName ?? '\u0000'));
};
