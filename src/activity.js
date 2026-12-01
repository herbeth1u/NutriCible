// src/activity.js — calories actives d'un jour : lecture bornée d'une saisie et message de correction. Fonctions pures, aucune logique de calcul nouvelle
// (la lecture d'un nombre de calories actives est celle de src/day.js ; le budget vient de src/calc/balance.js).
// Entrées : la config (`activity`). Sorties : clampActive, activityNote.

import { fmtKcal } from './calc.js';
import { readActiveInput } from './day.js';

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
