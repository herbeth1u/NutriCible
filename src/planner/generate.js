// src/planner/generate.js — génération d'une semaine, régénération d'un jour, changement des calories actives (repas gardés si possible) ou du cheat meal d'un jour.
// Entrées : `ctx`, une graine, des jours { active, cheat }, un planning et l'index du jour à refaire.
// Sorties : generateWeek, regenerateDay, setDayActive, setDayCheat, carryAdjust (plannings, jamais modifiés en place).

import { mixSeed, mulberry32, sample, uint } from './rng.js';
import { PLAN_VERSION, monthOf, optionalSlots, slotsFor, withPlanMonth } from './rules.js';
import { dayComplete, partsOf, planBatches } from './batch.js';
import { baseFilter, canLegume, emptyState, poolFor, stateOf } from './pool.js';
import { drawDay } from './draw.js';
import { clonePlan, planBalance, planBudgets } from './budget.js';
import { completeCheatDay } from './cheat-day.js';
import { keepDay } from './keep-day.js';
import { dropTweaksOf, tuneDayInPlan } from './tune.js';
import { readActive } from '../day.js';
import { balanceWeekMacros } from './week-macros.js';

/** Tentatives de la semaine avec paquets de plats en plusieurs fois avant de la générer sans paquet. */
const BATCH_TRIES = 5;

/**
 * Génère une semaine. `days` : calories actives et cheat meal de chaque jour { active, cheat } (par défaut ceux de la semaine type, `ctx.week`).
 * Ordre du tirage : jours de cheat meal (leur bloc), paquets de plats en plusieurs fois (`planBatches`, leurs parts posées sur leurs jours), jours à légumineuses
 * (tirés d'abord, parmi les jours ordinaires), puis les autres du plus contraint au moins contraint ; les jours de cheat sont ensuite complétés (`completeCheatDay`)
 * si leur dépense dépasse le bloc. Un jour qui porte une part et dont un créneau obligatoire reste vide fait recommencer la semaine avec de nouveaux paquets ;
 * après `BATCH_TRIES` échecs, la semaine est générée sans paquet. Sans paquet tiré (aucun plat en plusieurs fois, `maxPerWeek: 0`), un seul passage, comme avant.
 */
export function generateWeek(ctx, { seed = 1, days = null } = {}) {
  for (let k = 0; k < BATCH_TRIES; k += 1) {
    const plan = buildWeek(ctx, { seed, days }, k);
    if (plan) return plan;
  }
  return buildWeek(ctx, { seed, days }, -1);
}

/** Une génération de la semaine ; `attempt` : n° de la tentative de paquets (`planBatches`), -1 sans paquet. null si un jour imposé n'a pas pu être rempli. */
function buildWeek(ctx, { seed, days }, attempt) {
  const { config } = ctx;
  const s = uint(seed);
  const plan = {
    v: PLAN_VERSION, seed: s, month: monthOf(ctx), adjust: 1,
    days: ctx.week.map((w, i) => ({ label: w.label, active: readActive(days?.[i]?.active ?? w.active, config.activity?.max), cheat: (days?.[i]?.cheat ?? w.cheat) === true, seed: mixSeed(s, i + 1), adjust: 1, meals: [], removed: [] })),
  };
  const none = emptyState(ctx, plan);
  const open = [];
  plan.days.forEach((d, i) => {
    if (d.cheat) d.meals = drawDay(ctx, d, d.seed, stateOf(ctx, plan, i));
    else open.push(i);
  });
  const pinned = attempt < 0 ? {} : planBatches(ctx, plan, mulberry32(mixSeed(s, 0xba7c, attempt)));
  for (const [i, parts] of Object.entries(pinned)) plan.days[i].meals = Object.entries(parts); // posées d'abord : le budget de variété et l'état de la semaine les voient
  const balance = planBalance(ctx, plan); // ne dépend que des calories actives, des cheat meals et de leurs blocs : les tirages suivants ne le changent pas
  const budgets = balance?.days.map((d) => d.budget) ?? null;
  // Jours qui devront contenir une légumineuse : min(minLegumeMeals, jours ordinaires), en préférant ceux qui peuvent en accueillir une.
  const legumeNeeded = Math.min(config.planner.rules.minLegumeMeals, open.length);
  const legumeRng = mulberry32(mixSeed(s, 0x1e90));
  const able = open.filter((i) => canLegume(ctx, plan.days[i], none));
  const legumeDays = new Set(sample(legumeRng, able, legumeNeeded));
  if (legumeDays.size < legumeNeeded) for (const i of sample(legumeRng, open.filter((i) => !legumeDays.has(i)), legumeNeeded - legumeDays.size)) legumeDays.add(i);
  const tight = (i) => Math.min(...slotsFor(ctx, plan.days[i]).filter((sl) => !optionalSlots(ctx, plan.days[i]).includes(sl)).map((sl) => poolFor(ctx, plan.days[i], sl, baseFilter(ctx, none)).length));
  const order = [...open].sort((a, b) => tight(a) - tight(b) || a - b);
  for (const i of order) {
    plan.days[i].meals = drawDay(ctx, plan.days[i], plan.days[i].seed, stateOf(ctx, plan, i), { budget: budgets?.[i] ?? null, legume: legumeDays.has(i), pinned: pinned[i] });
    if (pinned[i] && !dayComplete(ctx, plan.days[i])) return null;
  }
  // Jours de cheat meal : complétés une fois les autres jours tirés (ils voient les repas déjà pris de la semaine).
  plan.days.forEach((d, i) => { if (d.cheat) completeCheatDay(ctx, plan, i); });
  // Retouche des quantités : une fois tous les jours tirés. Les jours de cheat meal ne se retouchent pas.
  for (const i of order) tuneDayInPlan(ctx, plan, i, budgets?.[i] ?? null);
  // Seconde passe : bilan des macros de la semaine (le manque restant est affiché, jamais caché).
  balanceWeekMacros(ctx, plan, balance);
  return plan;
}

/**
 * Retire les repas d'un jour puis le retire au sort : mêmes calories actives et même case cheat meal, graine propre au jour. Le jour doit contenir une
 * légumineuse si les autres jours en contiennent moins que le minimum de la semaine : le jour est tiré directement avec cette
 * exigence, jamais corrigé ensuite en modifiant un autre jour. Jour de cheat meal : pas d'exigence, seul l'avertissement de semaine signale le manque.
 */
function redrawDay(ctx, plan, index) {
  ctx = withPlanMonth(ctx, plan); // la semaine garde son mois : le sélecteur de l'interface ne s'applique qu'à la prochaine génération
  const day = plan.days[index];
  const pinned = partsOf(ctx, day); // les parts d'un plat en plusieurs fois du jour restent : seuls les autres créneaux changent
  day.meals = Object.entries(pinned);
  day.removed = []; // un nouveau tirage repart de zéro : les repas retirés ne sont pas conservés
  const state = stateOf(ctx, plan, index);
  const legume = !day.cheat && state.legume < ctx.config.planner.rules.minLegumeMeals;
  const budget = planBudgets(ctx, plan)?.[index] ?? null;
  day.meals = drawDay(ctx, day, day.seed, state, { budget, legume, pinned });
  delete day.tweaks; // les retouches sont recalculées de zéro pour ce jour ; les autres jours gardent les leurs
  if (day.cheat) completeCheatDay(ctx, plan, index);
  else tuneDayInPlan(ctx, plan, index, budget);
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

/** Le planning sans les parts de plats en plusieurs fois du jour `index` (leurs retouches comprises). */
function withoutParts(ctx, plan, index) {
  const parts = partsOf(ctx, plan.days[index]);
  if (!Object.keys(parts).length) return plan;
  const next = clonePlan(plan);
  const day = next.days[index];
  day.meals = day.meals.filter(([slot, id]) => parts[slot] !== id);
  for (const [slot, id] of Object.entries(parts)) dropTweaksOf(day, slot, id);
  return next;
}

/**
 * Change les calories actives d'un jour : les budgets des autres jours changent, leurs repas non (leurs facteurs sont recalculés). Le jour garde ses
 * repas tant que c'est possible (`keepDay` : seuls les créneaux devenus invalides ou nouveaux sont tirés, quantités retouchées, ajustement et repas
 * retirés gardés) ; sinon il est tiré de nouveau, l'ajustement du jour repasse à ×1 et les repas retirés sont vidés. Plafond : config.activity.max.
 */
export function setDayActive(ctx, plan, index, active, { seed } = {}) {
  const value = readActive(active, ctx.config.activity?.max);
  if (!plan.days[index] || plan.days[index].active === value) return plan;
  const base = value > 0 ? plan : withoutParts(ctx, plan, index); // un jour sans calories actives ne porte plus de part : l'audit signale le paquet incomplet
  const kept = keepDay(ctx, base, index, value, { seed });
  if (kept) return kept;
  const next = clonePlan(base);
  next.days[index].active = value;
  next.days[index].adjust = 1;
  next.days[index].seed = seed === undefined ? mixSeed(next.days[index].seed, 2) : uint(seed);
  return redrawDay(ctx, next, index);
}

/** Coche ou décoche le cheat meal d'un jour et le regénère (mêmes effets sur les autres jours et sur l'ajustement que `setDayActive`). */
export function setDayCheat(ctx, plan, index, cheat, { seed } = {}) {
  const value = cheat === true;
  if (!plan.days[index] || plan.days[index].cheat === value) return plan;
  const next = clonePlan(plan);
  next.days[index].cheat = value;
  next.days[index].adjust = 1;
  next.days[index].seed = seed === undefined ? mixSeed(next.days[index].seed, 3) : uint(seed);
  return redrawDay(ctx, next, index);
}

/**
 * Nouvelle semaine générée à la place de `previous` : garde l'ajustement de la semaine et celui des jours dont les calories actives et le cheat meal
 * n'ont pas changé (les repas retirés ne sont jamais repris). Sans `previous`, `next` est rendu tel quel.
 */
export function carryAdjust(next, previous) {
  if (!previous) return next;
  const out = clonePlan(next);
  out.adjust = previous.adjust ?? 1;
  out.days.forEach((d, i) => { if (previous.days[i]?.active === d.active && previous.days[i]?.cheat === d.cheat) d.adjust = previous.days[i].adjust ?? 1; });
  return out;
}
