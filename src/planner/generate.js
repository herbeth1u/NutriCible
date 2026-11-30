// src/planner/generate.js — génération d'une semaine, régénération d'un jour, changement de type de journée.
// Entrées : `ctx`, une graine, des types de journée, un planning et l'index du jour à refaire.
// Sorties : generateWeek, regenerateDay, setDayType, carryAdjust (plannings, jamais modifiés en place).

import { mixSeed, mulberry32, pickOne, sample, uint } from './rng.js';
import { PLAN_VERSION, dayTypeOf, isFixedType, monthOf, optionalSlots, slotsFor, withPlanMonth } from './rules.js';
import { baseFilter, canLegume, canSalmon, emptyState, poolFor, stateOf } from './pool.js';
import { drawDay } from './draw.js';
import { clonePlan, planBudgets } from './budget.js';
import { tuneDayInPlan } from './tune.js';
import { balanceWeekMacros } from './week-macros.js';

/**
 * Génère une semaine. `dayTypes` : types de journée de chaque jour (par défaut ceux de la semaine type).
 * Ordre du tirage : jours fixes (cheat meal), jour du saumon et jours à légumineuses (tirés d'abord, parmi les jours ouverts),
 * puis les autres du plus contraint au moins contraint.
 */
export function generateWeek(ctx, { seed = 1, dayTypes = null } = {}) {
  const { config } = ctx;
  const s = uint(seed);
  const plan = {
    v: PLAN_VERSION, seed: s, month: monthOf(ctx), adjust: 1,
    days: ctx.week.map((w, i) => ({ label: w.label, dayType: dayTypes?.[i] ?? w.dayType, seed: mixSeed(s, i + 1), adjust: 1, meals: [], removed: [] })),
  };
  const dts = plan.days.map((d) => dayTypeOf(config, d.dayType));
  const none = emptyState(ctx, plan);
  const open = [];
  plan.days.forEach((d, i) => {
    if (isFixedType(config, d.dayType)) d.meals = drawDay(ctx, dts[i], d.seed, stateOf(ctx, plan, i));
    else open.push(i);
  });
  const budgets = planBudgets(ctx, plan);
  const rng = mulberry32(mixSeed(s, 0x5a1d));
  const salmonDays = open.filter((i) => canSalmon(ctx, dts[i], none));
  const salmonDay = salmonDays.length ? pickOne(rng, salmonDays) : -1;
  // Jours qui devront contenir une légumineuse : min(minLegumeMeals, jours ouverts), en préférant ceux qui peuvent en accueillir une.
  const legumeNeeded = Math.min(config.planner.rules.minLegumeMeals, open.length);
  const legumeRng = mulberry32(mixSeed(s, 0x1e90));
  const able = open.filter((i) => canLegume(ctx, dts[i], none));
  const legumeDays = new Set(sample(legumeRng, able, legumeNeeded));
  if (legumeDays.size < legumeNeeded) for (const i of sample(legumeRng, open.filter((i) => !legumeDays.has(i)), legumeNeeded - legumeDays.size)) legumeDays.add(i);
  const tight = (i) => Math.min(...slotsFor(ctx, dts[i]).filter((sl) => !optionalSlots(ctx, dts[i]).includes(sl)).map((sl) => poolFor(ctx, dts[i], sl, baseFilter(ctx, none)).length));
  const order = [...open].sort((a, b) => (a === salmonDay ? -1 : b === salmonDay ? 1 : 0) || tight(a) - tight(b) || a - b);
  for (const i of order) {
    plan.days[i].meals = drawDay(ctx, dts[i], plan.days[i].seed, stateOf(ctx, plan, i), { budget: budgets?.[i] ?? null, salmon: i === salmonDay, legume: legumeDays.has(i) });
  }
  // Retouche des quantités : une fois tous les jours tirés. Les jours fixes n'ont pas de budget (aucune retouche).
  for (const i of order) tuneDayInPlan(ctx, plan, i, budgets?.[i] ?? null);
  // Seconde passe : bilan des macros de la semaine (le manque restant est affiché, jamais caché).
  balanceWeekMacros(ctx, plan, budgets);
  return plan;
}

/**
 * Retire les repas d'un jour puis le retire au sort : même type de journée, graine propre au jour. Le jour doit contenir une
 * légumineuse si les autres jours en contiennent moins que le minimum de la semaine : le jour est tiré directement avec cette
 * exigence, jamais corrigé ensuite en modifiant un autre jour. Jour fixe (cheat meal) : pas d'exigence, seul l'avertissement de semaine signale le manque.
 */
function redrawDay(ctx, plan, index) {
  ctx = withPlanMonth(ctx, plan); // la semaine garde son mois : le sélecteur de l'interface ne s'applique qu'à la prochaine génération
  const day = plan.days[index];
  const dt = dayTypeOf(ctx.config, day.dayType);
  day.meals = [];
  day.removed = []; // un nouveau tirage repart de zéro : les repas retirés ne sont pas conservés
  const state = stateOf(ctx, plan, index);
  const fixed = isFixedType(ctx.config, day.dayType);
  const salmon = !fixed && state.salmon === 0 && canSalmon(ctx, dt, state); // le saumon de la semaine ne doit pas disparaître
  const legume = !fixed && state.legume < ctx.config.planner.rules.minLegumeMeals;
  const budget = planBudgets(ctx, plan)?.[index] ?? null;
  day.meals = drawDay(ctx, dt, day.seed, state, { budget, salmon, legume });
  delete day.tweaks; // les retouches sont recalculées de zéro pour ce jour ; les autres jours gardent les leurs
  tuneDayInPlan(ctx, plan, index, budget);
  return plan;
}

/**
 * Regénère un jour (les autres ne bougent pas). Sans `seed`, la graine suivante est dérivée de celle du jour.
 * L'ajustement du jour est conservé ; les repas retirés sont vidés.
 */
export function regenerateDay(ctx, plan, index, { seed } = {}) {
  if (!plan.days[index]) return plan;
  const next = clonePlan(plan);
  next.days[index].seed = seed === undefined ? mixSeed(next.days[index].seed, 1) : uint(seed);
  return redrawDay(ctx, next, index);
}

/**
 * Change le type d'un jour et le regénère : les budgets des autres jours changent, leurs repas non (leurs facteurs sont recalculés).
 * L'ajustement du jour repasse à ×1 et les repas retirés sont vidés.
 */
export function setDayType(ctx, plan, index, dayTypeId, { seed } = {}) {
  if (!plan.days[index] || plan.days[index].dayType === dayTypeId || !dayTypeOf(ctx.config, dayTypeId)) return plan;
  const next = clonePlan(plan);
  next.days[index].dayType = dayTypeId;
  next.days[index].adjust = 1;
  next.days[index].seed = seed === undefined ? mixSeed(next.days[index].seed, 2) : uint(seed);
  return redrawDay(ctx, next, index);
}

/**
 * Nouvelle semaine générée à la place de `previous` : garde l'ajustement de la semaine et celui des jours dont le type n'a pas
 * changé (les repas retirés ne sont jamais repris). Sans `previous`, `next` est rendu tel quel.
 */
export function carryAdjust(next, previous) {
  if (!previous) return next;
  const out = clonePlan(next);
  out.adjust = previous.adjust ?? 1;
  out.days.forEach((d, i) => { if (previous.days[i]?.dayType === d.dayType) d.adjust = previous.days[i].adjust ?? 1; });
  return out;
}
