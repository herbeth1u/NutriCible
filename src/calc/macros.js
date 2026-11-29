// src/calc/macros.js — types partagés du calcul et opérations sur les macros (kcal, protéines, glucides, lipides, fibres).
// Entrées : des objets de macros { kcal, protein, carbs, fat, fiber } ; aucune dépendance.
// Sorties : MACRO_KEYS, zero, scale, add, sum, normPer100.

/**
 * @typedef {{kcal:number, protein:number, carbs:number, fat:number, fiber:number}} Macros
 * @typedef {'cru'|'cuit'} CookState
 * @typedef {Object} Food  aliment résolu (table + modifications + calcul des aliments composés)
 * @property {string} id  @property {string} name  @property {string} type
 * @property {string} state  état de référence : valeurs pour 100 g ET quantités des repas
 * @property {Macros} per100  valeurs pour 100 g dans l'état de référence
 * @property {number} [coef]  poids cuit / poids cru (aliments ⇄ uniquement)
 * @property {'recueil'|'perso'} origin
 * @typedef {Object} MealDef  repas tel que stocké : liste de couples [id d'aliment, quantité en g]
 */

export const MACRO_KEYS = ['kcal', 'protein', 'carbs', 'fat', 'fiber'];

export const zero = () => ({ kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 });
export const scale = (m, k) => ({ kcal: m.kcal * k, protein: m.protein * k, carbs: m.carbs * k, fat: m.fat * k, fiber: m.fiber * k });
export const add = (a, b) => ({ kcal: a.kcal + b.kcal, protein: a.protein + b.protein, carbs: a.carbs + b.carbs, fat: a.fat + b.fat, fiber: a.fiber + b.fiber });
export const sum = (list) => list.reduce(add, zero());
export const normPer100 = (p = {}) => ({ kcal: +p.kcal || 0, protein: +p.protein || 0, carbs: +p.carbs || 0, fat: +p.fat || 0, fiber: +p.fiber || 0 });
