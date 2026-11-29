// src/planner/plan-edit.js — retrait et rétablissement d'un repas, réalignement du jour, remplacement par un repas équivalent.
// Entrées : un planning, des index de jour et de repas, `ctx` pour l'ordre des créneaux et le budget.
// Sorties : removeMealAt, restoreMealAt, realignedDayAdjust, replacePlanMeal (plannings, jamais modifiés en place).

import { dayTypeOf, slotsFor } from './rules.js';
import { clampAdjust, clonePlan } from './budget.js';
import { dropTweaksOf } from './tune.js';
import { viewPlan } from './view.js';

/** Retire le repas n° `mealIndex` d'un jour : il passe dans `removed` (il compte encore pour le facteur et le budget du jour). */
export function removeMealAt(plan, dayIndex, mealIndex) {
  if (!plan.days[dayIndex]?.meals[mealIndex]) return plan;
  const next = clonePlan(plan);
  const day = next.days[dayIndex];
  day.removed.push(day.meals.splice(mealIndex, 1)[0]);
  return next;
}

/** Rétablit le repas retiré n° `removedIndex` d'un jour, à sa place dans l'ordre des créneaux du type de journée. */
export function restoreMealAt(ctx, plan, dayIndex, removedIndex) {
  if (!plan.days[dayIndex]?.removed?.[removedIndex]) return plan;
  const next = clonePlan(plan);
  const day = next.days[dayIndex];
  const [entry] = day.removed.splice(removedIndex, 1);
  const dt = dayTypeOf(ctx.config, day.dayType);
  const order = dt ? slotsFor(ctx.config, dt) : [];
  const rank = (slot) => { const i = order.indexOf(slot); return i < 0 ? order.length : i; };
  const at = day.meals.findIndex(([slot]) => rank(slot) > rank(entry[0]));
  day.meals.splice(at < 0 ? day.meals.length : at, 0, entry);
  return next;
}

/**
 * Ajustement du jour qui ramène ses apports sur la cible de maintien `budget` (utile après un retrait ou un curseur) : le facteur
 * calculé `base` est celui d'avant le retrait, l'ajustement du jour compense donc les repas retirés et l'ajustement de la semaine.
 * Borné à la plage du jour.
 * Sans budget (pas de profil), jour fixe ou jour vide : l'ajustement actuel est rendu.
 */
export function realignedDayAdjust(ctx, plan, dayIndex) {
  const d = viewPlan(ctx, plan).days[dayIndex];
  if (!d || d.fixed || d.budget === null || !(d.totals.kcal > 0)) return plan.days[dayIndex]?.adjust ?? 1;
  return clampAdjust(ctx.config, 'day', d.budget / (d.totals.kcal * d.base * (plan.adjust ?? 1)));
}

/** Remplace un repas du planning (variante issue d'une substitution, par exemple) en gardant son créneau. */
export function replacePlanMeal(plan, index, fromMealId, toMealId) {
  const day = plan.days[index];
  const at = day?.meals.findIndex(([, id]) => id === fromMealId) ?? -1;
  if (at < 0) return plan;
  const next = clonePlan(plan);
  const slot = next.days[index].meals[at][0];
  next.days[index].meals[at][1] = toMealId;
  dropTweaksOf(next.days[index], slot, fromMealId); // le nouveau repas part sans retouche
  return next;
}
