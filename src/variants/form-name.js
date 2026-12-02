// src/variants/form-name.js — nom automatique du formulaire de repas (duplication et édition) : suit les remplacements d'aliment faits avec ⇄.
// Entrées : lignes du formulaire `{ id, g, from? }`, aliments du repas d'origine, nom de base, contexte `{ foodIdx, config, names }`.
// Sorties : withOrigin, swapsOf, formNameSuggestion. Pur : le champ `from` est local au formulaire, jamais enregistré.

import { uniqueName, variantName } from './name.js';

/**
 * Donne à chaque ligne le champ `from` = aliment de même rang du repas d'origine (`sourceIds`, ids des lignes d'aliment, dans l'ordre).
 * Aucun `from` (null partout) en création (`sourceIds` absent) ou si les longueurs diffèrent : les rangs ne coïncident plus. Ne modifie pas ses entrées.
 */
export function withOrigin(lines, sourceIds) {
  const same = Array.isArray(sourceIds) && sourceIds.length === lines.length;
  return lines.map((l, i) => ({ ...l, from: same ? sourceIds[i] : null }));
}

/** Remplacements en cours : `{ oldFoodId, newFoodId }` pour chaque ligne dont `from` existe et diffère de l'aliment courant, dans l'ordre des lignes (revenir à l'aliment d'origine annule). */
export const swapsOf = (lines) => lines.filter((l) => l.from && l.id && l.from !== l.id).map((l) => ({ oldFoodId: l.from, newFoodId: l.id }));

/**
 * Nom proposé d'après les remplacements : `variantName` chaîné dans l'ordre des lignes à partir de `baseName` (nom d'ouverture sans « (copie) »), puis rendu unique.
 * null sans remplacement (ou si aucun aliment n'est connu). `ctx.names` : noms des autres repas (le repas édité n'en fait pas partie).
 * @param {string} baseName @param {{oldFoodId:string, newFoodId:string}[]} swaps @param {{foodIdx:Map, config:object, names:string[]}} ctx
 */
export function formNameSuggestion(baseName, swaps, ctx) {
  let name = String(baseName);
  let done = 0;
  for (const { oldFoodId, newFoodId } of swaps) {
    const oldFood = ctx.foodIdx.get(oldFoodId);
    const newFood = ctx.foodIdx.get(newFoodId);
    if (!oldFood || !newFood) continue;
    name = variantName(name, oldFood, newFood, ctx.config.variants).name;
    done += 1;
  }
  return done ? uniqueName(name, ctx.names) : null;
}
