// scripts/validate/values.js : prédicats de valeurs et constantes partagés par les contrôles de data/.
// Entrées : aucune.
// Sorties : MACROS, STORED_TOTAL_KEYS, REMOVED_MEAL_KEYS, SLUG, isNum, isObj, dup, fold.

import { normalize } from '../../src/calc.js';

export const MACROS = ['kcal', 'protein', 'carbs', 'fat', 'fiber'];
export const STORED_TOTAL_KEYS = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'totals', 'total', 'macros'];
/** Champs supprimés des repas (format 7) : leur présence dans le recueil est une erreur. */
export const REMOVED_MEAL_KEYS = ['contexts'];
export const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const dup = (list) => list.filter((x, i) => list.indexOf(x) !== i);
/** Forme comparable d'un texte : minuscules, accents et ’ retirés (comparaison de `court` et des qualificatifs de `variants`). */
export const fold = (s) => normalize(String(s).replace(/’/g, "'"));
