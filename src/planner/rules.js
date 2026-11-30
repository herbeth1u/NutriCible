// src/planner/rules.js — types de journée, calories actives du jour, créneaux par seuils et drapeaux de règles d'un repas (aucun tirage).
// Entrées : `ctx` (config, cibles) ou `config` (bloc `planner`), un type de journée, un repas résolu, un planning.
// Sorties : dayTypeOf, activeOf, slotsFor, optionalSlots, flagsOf, isLegume, foodIdsOf, withPlanMonth… ; monthOf, mealIndex, NEEDS, SLOT (internes).

import { activeKcal, emptyProfile } from '../calc.js';
import { isMonth } from '../season.js';

/** Créneaux : les noms sont ceux des catégories de repas (config.categories). */
export const SLOT = { breakfast: 'Petit-déjeuner', lunch: 'Déjeuner', snack: 'Collation', effort: "Pendant l'effort", recovery: 'Récupération', dinner: 'Dîner', cheat: 'Repas plaisir' };

export const PLAN_VERSION = 1;
/** Mois de référence du contexte (entier 1–12) ou null. */
export const monthOf = (ctx) => (isMonth(ctx?.month) ? ctx.month : null);
/** Contexte d'un planning existant : son mois (plan.month) remplace celui du contexte. */
export const withPlanMonth = (ctx, plan) => { const m = isMonth(plan?.month) ? plan.month : null; return ctx.month === m ? ctx : { ...ctx, month: m }; };

export const mealIndex = (ctx) => ctx.mealIdx ?? new Map(ctx.meals.map((m) => [m.id, m]));
export const dayTypeOf = (config, id) => config.dayTypes.find((t) => t.id === id) ?? null;
export const isFixedType = (config, id) => config.planner.fixedDayTypes.includes(id);
/**
 * Calories actives du jour (kcal) : celles de la cible du type de journée quand le profil est complet, sinon le milieu de plage de sa sortie
 * (1 500 pour la longue : aucune donnée personnelle). Toute la sélection par seuils (créneaux, pools, lait + cacao) lit ce nombre.
 */
export function activeOf(ctx, dt) {
  const t = ctx.targets?.[dt.id];
  return t ? t.active : activeKcal(dt.outing, emptyProfile(), ctx.config);
}
const EPS = 1e-9;
/** Jour long : petit-déjeuner « OK avant effort », repas de midi et du soir copieux, sortie le matin. */
export const isLongDay = (ctx, dt) => activeOf(ctx, dt) >= ctx.config.planner.activity.longFrom - EPS;

/**
 * Créneaux d'un jour, dans l'ordre de la journée, d'après ses calories actives `a` : Petit-déjeuner, Déjeuner, Dîner et Collation (optionnelle) ;
 * « Pendant l'effort » dès `effort.optionalFrom` ; « Récupération » quand `recovery.carbShare × a / 4` atteint `recovery.minCarbs` g.
 * Dès `longFrom` la sortie est le matin (effort et récupération avant le déjeuner), sinon le soir. Un jour fixe (cheat meal) : « Repas plaisir » seul.
 */
export function slotsFor(ctx, dt) {
  const { config } = ctx;
  if (isFixedType(config, dt.id)) return [SLOT.cheat];
  const a = activeOf(ctx, dt);
  const { effort, recovery, longFrom } = config.planner.activity;
  const out = [];
  if (a >= effort.optionalFrom - EPS) out.push(SLOT.effort);
  if ((recovery.carbShare * a) / 4 >= recovery.minCarbs - EPS) out.push(SLOT.recovery);
  const day = [SLOT.breakfast, SLOT.lunch, SLOT.snack, SLOT.dinner];
  return a >= longFrom - EPS ? [SLOT.breakfast, ...out, SLOT.lunch, SLOT.snack, SLOT.dinner] : [...day.slice(0, 3), ...out, SLOT.dinner];
}

/**
 * Créneaux optionnels d'un jour, dans l'ordre des créneaux : la collation, et « Pendant l'effort » tant que `a` < `effort.requiredFrom`
 * (obligatoire au-delà). « Récupération » est obligatoire quand elle existe. Aucun sur un jour fixe.
 */
export function optionalSlots(ctx, dt) {
  if (isFixedType(ctx.config, dt.id)) return [];
  const a = activeOf(ctx, dt);
  const req = ctx.config.planner.activity.effort.requiredFrom;
  return slotsFor(ctx, dt).filter((s) => s === SLOT.snack || (s === SLOT.effort && a < req - EPS));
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
export const milkCocoaAllowed = (ctx, dt) => activeOf(ctx, dt) >= ctx.config.planner.rules.milkCocoa.fromActive - EPS;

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
