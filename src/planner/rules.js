// src/planner/rules.js — calories actives du jour, créneaux par seuils, jour de cheat meal et drapeaux de règles d'un repas (aucun tirage).
// Entrées : `ctx` (config, profil) ou `config` (bloc `planner`), un jour { active, cheat }, un repas résolu, un planning.
// Sorties : activeOf, slotsFor, optionalSlots, completionSlots, flagsOf, isLegume, foodIdsOf, withPlanMonth… ; monthOf, mealIndex, NEEDS, SLOT (internes).

import { isMonth } from '../season.js';

/** Créneaux : les noms sont ceux des catégories de repas (config.categories). */
export const SLOT = { breakfast: 'Petit-déjeuner', lunch: 'Déjeuner', snack: 'Collation', effort: "Pendant l'effort", recovery: 'Récupération', dinner: 'Dîner', cheat: 'Repas plaisir' };

export const PLAN_VERSION = 2;
/** Mois de référence du contexte (entier 1–12) ou null. */
export const monthOf = (ctx) => (isMonth(ctx?.month) ? ctx.month : null);
/** Contexte d'un planning existant : son mois (plan.month) remplace celui du contexte. */
export const withPlanMonth = (ctx, plan) => { const m = isMonth(plan?.month) ? plan.month : null; return ctx.month === m ? ctx : { ...ctx, month: m }; };

export const mealIndex = (ctx) => ctx.mealIdx ?? new Map(ctx.meals.map((m) => [m.id, m]));
const EPS = 1e-9;
/** Calories actives du jour (kcal) : `day.active` s'il est fini et positif, sinon 0. Toute la sélection par seuils (créneaux, pools, lait + cacao) lit ce nombre. */
export const activeOf = (day) => (typeof day?.active === 'number' && Number.isFinite(day.active) && day.active > 0 ? day.active : 0);
/** Jour long : petit-déjeuner « OK avant effort », repas de midi et du soir copieux, sortie le matin. */
export const isLongDay = (ctx, day) => activeOf(day) >= ctx.config.planner.activity.longFrom - EPS;

/** Créneaux d'un jour ordinaire de `a` calories actives (voir `slotsFor`). */
function regularSlots(ctx, a) {
  const { effort, recovery, longFrom } = ctx.config.planner.activity;
  const out = [];
  if (a >= effort.optionalFrom - EPS) out.push(SLOT.effort);
  if ((recovery.carbShare * a) / 4 >= recovery.minCarbs - EPS) out.push(SLOT.recovery);
  const day = [SLOT.breakfast, SLOT.lunch, SLOT.snack, SLOT.dinner];
  return a >= longFrom - EPS ? [SLOT.breakfast, ...out, SLOT.lunch, SLOT.snack, SLOT.dinner] : [...day.slice(0, 3), ...out, SLOT.dinner];
}

/**
 * Créneaux d'un jour, dans l'ordre de la journée, d'après ses calories actives `a` : Petit-déjeuner, Déjeuner, Dîner et Collation (optionnelle) ;
 * « Pendant l'effort » dès `effort.optionalFrom` ; « Récupération » quand `recovery.carbShare × a / 4` atteint `recovery.minCarbs` g.
 * Dès `longFrom` la sortie est le matin (effort et récupération avant le déjeuner), sinon le soir. Un jour de cheat meal : « Repas plaisir » seul
 * (les repas qui le complètent, quand la dépense dépasse le cheat meal, sont tirés à part : `completionSlots`).
 */
export const slotsFor = (ctx, day) => (day.cheat === true ? [SLOT.cheat] : regularSlots(ctx, activeOf(day)));

/**
 * Créneaux d'un jour ordinaire qui s'ajoutent au cheat meal d'un jour de cheat, dans l'ordre de la spécification : « Pendant l'effort » (dès
 * `effort.optionalFrom`), « Récupération » (s'il existe), Collation, Dîner, Déjeuner, Petit-déjeuner.
 */
export function completionSlots(ctx, day) {
  const regular = regularSlots(ctx, activeOf(day));
  return [SLOT.effort, SLOT.recovery, SLOT.snack, SLOT.dinner, SLOT.lunch, SLOT.breakfast].filter((s) => regular.includes(s));
}

/** Ordre d'affichage des repas d'un jour : ses créneaux ; un jour de cheat meal : « Repas plaisir », puis les créneaux d'un jour ordinaire de même activité. */
export const slotOrder = (ctx, day) => (day.cheat === true ? [SLOT.cheat, ...regularSlots(ctx, activeOf(day))] : slotsFor(ctx, day));

/**
 * Créneaux optionnels d'un jour, dans l'ordre des créneaux : la collation, et « Pendant l'effort » tant que `a` < `effort.requiredFrom`
 * (obligatoire au-delà). « Récupération » est obligatoire quand elle existe. Aucun un jour de cheat meal.
 */
export function optionalSlots(ctx, day) {
  if (day.cheat === true) return [];
  const a = activeOf(day);
  const req = ctx.config.planner.activity.effort.requiredFrom;
  return slotsFor(ctx, day).filter((s) => s === SLOT.snack || (s === SLOT.effort && a < req - EPS));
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
/** Lait + cacao sucré : seulement dès `milkCocoa.fromActive` kcal actives. */
export const milkCocoaAllowed = (ctx, day) => activeOf(day) >= ctx.config.planner.rules.milkCocoa.fromActive - EPS;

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
