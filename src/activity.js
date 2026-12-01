// src/activity.js — calories actives d'un jour : valeurs des 4 raccourcis et lecture bornée d'une saisie. Fonctions pures, aucune logique de calcul nouvelle
// (la lecture d'un nombre de calories actives est celle de src/day.js ; le budget vient de src/calc/balance.js).
// Entrées : le profil (`activeShortcuts`) et la config (`activity`). Sorties : shortcutValues, clampActive, activityNote.

import { fmtKcal } from './calc.js';
import { readActiveInput } from './day.js';

const SHORTCUTS = 4;
const isValue = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/**
 * Les 4 valeurs des raccourcis du curseur : celle du profil (`profile.activeShortcuts[k]`) quand elle est un nombre positif ou nul,
 * sinon celle de la config (`config.activity.shortcuts[k]`). Un profil absent ou sans raccourcis donne les valeurs par défaut.
 * @returns {number[]}
 */
export const shortcutValues = (profile, config) => Array.from({ length: SHORTCUTS }, (_, k) => (isValue(profile?.activeShortcuts?.[k]) ? profile.activeShortcuts[k] : config.activity.shortcuts[k]));

/**
 * Calories actives lues dans une saisie : entier de 0 à `config.activity.max`. Vide, négatif ou non numérique : 0 ; au-delà du maximum : le maximum ; jamais refusé.
 * @param {number|string|null|undefined} v @returns {number}
 */
export const clampActive = (v, config) => readActiveInput(v, config?.activity?.max);

/**
 * Message d'une saisie corrigée (« ramenée à… »), ou '' quand elle est lue telle quelle. Lu à voix haute par la région `aria-live` du champ.
 * @param {number|string|null|undefined} raw la saisie brute @param {number} max `config.activity.max`
 */
export function activityNote(raw, max) {
  const text = typeof raw === 'string' ? raw.trim() : raw;
  if (text === '' || text === null || text === undefined) return 'Champ vide : lu comme 0 kcal.';
  const n = Number(text);
  if (!Number.isFinite(n)) return 'Valeur non numérique : lue comme 0 kcal.';
  if (n < 0) return 'Valeur négative : lue comme 0 kcal.';
  if (n > max) return `Valeur trop haute : ramenée à ${fmtKcal(max)} kcal (maximum).`;
  return Number.isInteger(n) ? '' : `Arrondie à ${fmtKcal(readActiveInput(n, max))} kcal.`;
}
