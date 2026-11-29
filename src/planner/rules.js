// src/planner/rules.js — types de journée, créneaux, contextes et drapeaux de règles d'un repas (aucun tirage).
// Entrées : `config` (bloc `planner`), un type de journée, un repas résolu, un planning.
// Sorties : dayTypeOf, slotsFor, flagsOf, isLegume, foodIdsOf, withPlanMonth… ; monthOf, mealIndex, NEEDS (internes).

import { isMonth } from '../season.js';

export const PLAN_VERSION = 1;
/** Mois de référence du contexte (entier 1–12) ou null. */
export const monthOf = (ctx) => (isMonth(ctx?.month) ? ctx.month : null);
/** Contexte d'un planning existant : son mois (plan.month) remplace celui du contexte. */
export const withPlanMonth = (ctx, plan) => { const m = isMonth(plan?.month) ? plan.month : null; return ctx.month === m ? ctx : { ...ctx, month: m }; };

export const mealIndex = (ctx) => ctx.mealIdx ?? new Map(ctx.meals.map((m) => [m.id, m]));
export const dayTypeOf = (config, id) => config.dayTypes.find((t) => t.id === id) ?? null;
export const isFixedType = (config, id) => config.planner.fixedDayTypes.includes(id);
/** Créneaux d'un type de journée (catégories de repas, dans l'ordre de la journée). */
export const slotsFor = (config, dt) => config.planner.slots[dt.id] ?? config.planner.slots[dt.outing ? 'outing' : 'rest'];
/** Contextes acceptés pour un type de journée, du plus adapté au moins adapté (repli en cascade). */
export const contextsFor = (config, dt) => config.planner.contexts[dt.id] ?? [dt.context];

/**
 * Créneaux optionnels d'un type de journée (`config.planner.optional`), dans l'ordre des créneaux : un créneau l'est quand sa valeur
 * est « all » ou liste la sortie du type de journée (`dt.outing`). Aucun sur un jour fixe (cheat meal). Bloc absent : aucun.
 */
export function optionalSlots(config, dt) {
  const o = config.planner.optional;
  if (!o || isFixedType(config, dt.id)) return [];
  return slotsFor(config, dt).filter((s) => o[s] === 'all' || (Array.isArray(o[s]) && o[s].includes(dt.outing)));
}

const FLAGS = new WeakMap(); // config → (repas → drapeaux) : évite de reparcourir les lignes à chaque tirage
export function flagsOf(meal, config) {
  let byMeal = FLAGS.get(config);
  if (!byMeal) { byMeal = new WeakMap(); FLAGS.set(config, byMeal); }
  let f = byMeal.get(meal);
  if (!f) {
    const r = config.planner.rules;
    const foods = meal.lines.filter((l) => l.kind === 'food');
    f = {
      legume: foods.some((l) => l.food?.type === r.legumeType),
      salmon: foods.some((l) => r.salmonFoods.includes(l.id)),
      offal: meal.manualTags.includes(r.offalTag),
      milkCocoa: foods.some((l) => r.milkCocoa.milk.includes(l.id)) && foods.some((l) => r.milkCocoa.cocoa.includes(l.id)),
    };
    byMeal.set(meal, f);
  }
  return f;
}
export const isLegume = (m, config) => flagsOf(m, config).legume;
export const isSalmon = (m, config) => flagsOf(m, config).salmon;
export const isOffal = (m, config) => flagsOf(m, config).offal;
export const hasMilkCocoa = (m, config) => flagsOf(m, config).milkCocoa;
/** Lait + cacao sucré : seulement les jours de sortie moyenne ou longue. */
export const milkCocoaAllowed = (config, dt) => config.planner.rules.milkCocoa.outings.includes(dt.outing);

export const NEEDS = { salmon: isSalmon, legume: isLegume };

const FOOD_IDS = new WeakMap(); // repas → identifiants d'aliments et d'ingrédients de recettes (distincts), comme la liste de courses
/** Aliments (et ingrédients de recettes) d'un repas : ce qu'il faut acheter, sans doublon. */
export function foodIdsOf(meal) {
  let ids = FOOD_IDS.get(meal);
  if (!ids) {
    ids = [...new Set(meal.lines.filter((l) => l.food && !l.missing).map((l) => l.id))];
    FOOD_IDS.set(meal, ids);
  }
  return ids;
}
