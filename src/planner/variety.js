// src/planner/variety.js — budget de répétitions de la semaine (part minimale de repas distincts).
// Entrées : `ctx` (config) et les jours { active, cheat } du planning.
// Sorties : varietyBudget (public) ; mandatorySlotCount, repeatsAllowed (internes au dossier).

import { optionalSlots, slotsFor } from './rules.js';

/**
 * Budget de répétitions de la semaine : `floor((1 − minDistinctShare) × créneaux obligatoires de la semaine hors jour de cheat meal)`. Une
 * répétition est un créneau dont le repas est déjà dans la semaine ; une fois le budget consommé, aucune nouvelle répétition n'est tirée.
 * Seuls les créneaux obligatoires comptent : un créneau optionnel peut être omis, et la part de repas distincts doit rester tenue même
 * quand tous le sont (sinon le plancher ne vaudrait que pour une semaine complète).
 * `days` : les jours { active, cheat } du planning.
 */
export function varietyBudget(ctx, days) {
  return repeatsAllowed(ctx.config, mandatorySlotCount(ctx, days));
}

/** Créneaux obligatoires des jours ordinaires d'une semaine (jours de cheat meal et créneaux optionnels exclus). */
export function mandatorySlotCount(ctx, days) {
  return days.reduce((n, day) => {
    if (day.cheat === true) return n;
    const optional = optionalSlots(ctx, day);
    return n + slotsFor(ctx, day).filter((s) => !optional.includes(s)).length;
  }, 0);
}

/** Répétitions permises pour `slots` créneaux : `floor((1 − minDistinctShare) × slots)`. */
export const repeatsAllowed = (config, slots) => Math.floor((1 - config.planner.variety.minDistinctShare) * slots + 1e-9); // 1e-9 : (1 − 0,8) × 10 vaut 1,9999999999999996
