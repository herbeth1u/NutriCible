// src/planner/variety.js — budget de répétitions de la semaine (part minimale de repas distincts).
// Entrées : `ctx` (config, cibles) et le type de journée de chaque jour du planning.
// Sorties : varietyBudget (public) ; mandatorySlotCount, repeatsAllowed (internes au dossier).

import { dayTypeOf, isFixedType, optionalSlots, slotsFor } from './rules.js';

/**
 * Budget de répétitions de la semaine : `floor((1 − minDistinctShare) × créneaux obligatoires de la semaine hors jour fixe)`. Une
 * répétition est un créneau dont le repas est déjà dans la semaine ; une fois le budget consommé, aucune nouvelle répétition n'est tirée.
 * Seuls les créneaux obligatoires comptent : un créneau optionnel peut être omis, et la part de repas distincts doit rester tenue même
 * quand tous le sont (sinon le plancher ne vaudrait que pour une semaine complète).
 * `dayTypeIds` : le type de journée de chaque jour du planning.
 */
export function varietyBudget(ctx, dayTypeIds) {
  return repeatsAllowed(ctx.config, mandatorySlotCount(ctx, dayTypeIds));
}

/** Créneaux obligatoires des jours ordinaires d'une semaine (jours fixes et créneaux optionnels exclus). */
export function mandatorySlotCount(ctx, dayTypeIds) {
  return dayTypeIds.reduce((n, id) => {
    const dt = dayTypeOf(ctx.config, id);
    if (!dt || isFixedType(ctx.config, id)) return n;
    const optional = optionalSlots(ctx, dt);
    return n + slotsFor(ctx, dt).filter((s) => !optional.includes(s)).length;
  }, 0);
}

/** Répétitions permises pour `slots` créneaux : `floor((1 − minDistinctShare) × slots)`. */
export const repeatsAllowed = (config, slots) => Math.floor((1 - config.planner.variety.minDistinctShare) * slots + 1e-9); // 1e-9 : (1 − 0,8) × 10 vaut 1,9999999999999996
