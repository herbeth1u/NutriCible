// scripts/validate/values.js : prédicats de valeurs et constantes partagés par les contrôles de data/.
// Entrées : aucune.
// Sorties : MACROS, STORED_TOTAL_KEYS, SLUG, isNum, isObj, dup.

export const MACROS = ['kcal', 'protein', 'carbs', 'fat', 'fiber'];
export const STORED_TOTAL_KEYS = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'totals', 'total', 'macros'];
export const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const dup = (list) => list.filter((x, i) => list.indexOf(x) !== i);
