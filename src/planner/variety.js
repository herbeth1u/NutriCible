// src/planner/variety.js — budget de répétitions de la semaine (part minimale de repas distincts).
// Entrées : `ctx` (config, repas) et les jours { active, cheat } du planning (avec leurs repas, les parts d'un plat en plusieurs fois sont déduites).
// Sorties : varietyBudget (public) ; mandatorySlotCount, repeatsAllowed (internes au dossier).

import { isBatch, mealIndex, optionalSlots, slotsFor } from './rules.js';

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

/** Créneaux d'un jour occupés par une part d'un plat en plusieurs fois ; `day` : jour lu (`items`) ou jour d'un planning (`meals`). */
function batchSlots(day, idx) {
  const entries = day.items ? day.items.map((it) => [it.slot, it.meal]) : (day.meals ?? []).map(([slot, id]) => [slot, idx().get(id)]);
  return new Set(entries.filter(([, meal]) => isBatch(meal)).map(([slot]) => slot));
}

/**
 * Créneaux obligatoires des jours ordinaires d'une semaine (jours de cheat meal et créneaux optionnels exclus). Un créneau occupé par une
 * part d'un plat en plusieurs fois n'en est pas un : les parts n'entrent pas dans la variété (`stateOf` et `auditPlan` ne les comptent pas).
 */
export function mandatorySlotCount(ctx, days) {
  let index = null;
  const idx = () => (index ??= mealIndex(ctx)); // construit seulement si un jour porte des repas
  return days.reduce((n, day) => {
    if (day.cheat === true) return n;
    const optional = optionalSlots(ctx, day);
    const parts = batchSlots(day, idx);
    return n + slotsFor(ctx, day).filter((s) => !optional.includes(s) && !parts.has(s)).length;
  }, 0);
}

/** Répétitions permises pour `slots` créneaux : `floor((1 − minDistinctShare) × slots)`. */
export const repeatsAllowed = (config, slots) => Math.floor((1 - config.planner.variety.minDistinctShare) * slots + 1e-9); // 1e-9 : (1 − 0,8) × 10 vaut 1,9999999999999996
