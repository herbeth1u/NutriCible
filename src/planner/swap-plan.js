// src/planner/swap-plan.js — remplacement d'un seul repas : candidats, pastilles de règles non tenues, remplacement par rang.
// Entrées : `ctx`, un planning, l'index du jour et du repas ; le classement des candidats est dans src/swap.js.
// Sorties : swapCandidates, swapIssues, replacePlanMealAt.

import { fmtKcal } from '../calc.js';
import { MONTH_NAMES, isMonth, mealInSeason } from '../season.js';
import { SLOT, hasMilkCocoa, isOffal, isSalmon, milkCocoaAllowed } from './rules.js';
import { stateOf } from './pool.js';
import { clonePlan } from './budget.js';
import { dropTweaksOf } from './tune.js';

// Fenêtre « Remplacer un repas » (src/swap.js classe les repas par proximité) : on garde le créneau, le reste du jour est recalculé
// par `viewPlan`. Les règles sont celles du tirage (`flagsOf`, `milkCocoaAllowed`, `stateOf`) : aucune n'est redéfinie.
const SWAP_LABELS = {
  used: 'déjà dans la semaine', // information (niveau « info ») : réutiliser les ingrédients d'un repas déjà prévu est un avantage
  category: 'autre catégorie',
  salmon: 'Plafond de saumon',
  'milk-cocoa': 'lait + cacao réservés aux jours de {fromActive} kcal actives ou plus', // `{fromActive}` : seuil de la config, remplacé à l'affichage
};
const ordinal = (n) => (n === 1 ? '1er' : `${n}e`);

/** Le repas n° `mealIndex` d'un jour et ce qui est déjà pris dans le reste de la semaine (ce repas n'est pas compté). null si absent. */
function swapSetup(ctx, plan, dayIndex, mealIndex) {
  const day = plan.days[dayIndex];
  const entry = day?.meals[mealIndex];
  if (!entry || !day) return null;
  const rest = { ...plan, days: plan.days.map((d, i) => (i === dayIndex ? { ...d, meals: d.meals.filter((_, j) => j !== mealIndex) } : d)) };
  return { slot: entry[0], currentId: entry[1], day, state: stateOf(ctx, rest, -1), month: isMonth(plan.month) ? plan.month : null };
}

/** Ce que `meal` ne tiendrait pas (niveau `warn`) ou ce qu'il faut savoir (niveau `info`) à la place du repas du créneau : [{ code, label, level }]. */
function swapProblems(ctx, { slot, day, state, month }, meal) {
  const { config } = ctx;
  const rules = config.planner.rules;
  const out = [];
  const add = (code, label = SWAP_LABELS[code], level = 'warn') => out.push({ code, label, level });
  if (state.used.has(meal.id)) add('used', SWAP_LABELS.used, 'info');
  if (meal.category !== slot || !!meal.cheat !== (slot === SLOT.cheat)) add('category'); // le créneau « Repas plaisir » ne prend que des blocs cheat meal, comme le tirage
  if (hasMilkCocoa(meal, config) && !milkCocoaAllowed(ctx, day)) add('milk-cocoa', SWAP_LABELS['milk-cocoa'].replace('{fromActive}', fmtKcal(rules.milkCocoa.fromActive)));
  if (isOffal(meal, config) && state.offal >= rules.maxOffalPerWeek) add('offal', `${ordinal(rules.maxOffalPerWeek + 1)} repas d'abats`);
  if (isSalmon(meal, config) && state.salmon >= rules.maxSalmonMeals) add('salmon'); // plafond de saumon atteint hors le repas remplacé
  if (!mealInSeason(meal, month)) add('season', `hors saison en ${MONTH_NAMES[month - 1]}`); // pas de libellé fixe : il contient le mois du planning
  return out;
}

/**
 * Suggestions pour remplacer le repas n° `mealIndex` du jour `dayIndex` : repas complets de la catégorie du créneau (sur le créneau « Repas plaisir »,
 * les blocs cheat meal seulement), qui tiennent les règles dures : lait + cacao, le quota d'abats et le plafond de saumon (sans compter le repas remplacé) et la saison du planning (`plan.month`). Un repas déjà présent ailleurs dans la semaine est proposé (information
 * `used`, pas une règle) ; le repas actuel est exclu.
 * Ni classement ni limite : voir `rankMealSwaps` (src/swap.js).
 */
export function swapCandidates(ctx, plan, dayIndex, mealIndex) {
  const setup = swapSetup(ctx, plan, dayIndex, mealIndex);
  if (!setup) return [];
  return ctx.meals.filter((m) => !m.incomplete && m.id !== setup.currentId && swapProblems(ctx, setup, m).every((p) => p.level === 'info'));
}

/**
 * Pastilles d'un repas proposé : [{ code, label, level }]. Niveau `info` : `used` (déjà dans la semaine, plutôt un avantage). Niveau `warn` :
 * `category`, `milk-cocoa`, `offal` (quota d'abats dépassé), `salmon` (plafond de saumon dépassé) et `season` (hors saison au mois du planning). Choisir un repas signalé est permis : `auditPlan` affiche
 * ensuite le même message dans le planning (`repeat-cap` en information, les autres en avertissement).
 */
export function swapIssues(ctx, plan, dayIndex, mealIndex, meal) {
  const setup = swapSetup(ctx, plan, dayIndex, mealIndex);
  return setup && meal ? swapProblems(ctx, setup, meal) : [];
}

/**
 * Remplace le repas n° `mealIndex` d'un jour par `toMealId`, en gardant son créneau. Par rang et non par identifiant (en repli, un
 * jour peut contenir deux fois le même repas). Les autres jours, les repas retirés et les ajustements ne changent pas.
 */
export function replacePlanMealAt(plan, dayIndex, mealIndex, toMealId) {
  const entry = plan.days[dayIndex]?.meals[mealIndex];
  if (!entry || entry[1] === toMealId) return plan;
  const next = clonePlan(plan);
  next.days[dayIndex].meals[mealIndex][1] = toMealId;
  dropTweaksOf(next.days[dayIndex], entry[0], entry[1]); // les retouches de l'ancien repas disparaissent (sauf s'il figure encore dans le jour)
  return next;
}
