// src/planner/cheat-day.js — complément d'un jour de cheat meal dont la dépense dépasse le bloc cheat (3 000 kcal).
// Entrées : `ctx` (profil, config, repas), un planning dont le jour de cheat a déjà son bloc, l'index du jour.
// Sorties : completeCheatDay (interne au dossier). Règle : `docs/planificateur/`, jour de cheat meal.

import { restKcal } from '../calc.js';
import { mealWeight } from './draw.js';
import { cheatKcalOf } from './budget.js';
import { poolFor, stateOf } from './pool.js';
import { mixSeed, mulberry32, pickWeighted } from './rng.js';
import { SLOT, activeOf, completionSlots, foodIdsOf, isOffal, isSalmon, slotOrder } from './rules.js';

/** Écart E − K du jour : dépense du jour moins kcal du cheat meal (le bloc, sinon `cheat.kcal`) ; null sans profil complet. Positif : de quoi compléter. */
function cheatGap(ctx, day) {
  if (!ctx.profile) return null;
  return restKcal(ctx.profile, ctx.config.calc) + activeOf(day) - (cheatKcalOf(ctx, day) ?? ctx.config.cheat.kcal);
}

/**
 * Complète le jour de cheat meal `index` avec des repas de créneaux (facteur 1), dans l'ordre de `completionSlots` : un repas à la fois, tant que le
 * total ajouté reste sous G × (1 − tol), avec G = E − K et tol = `optionalLast.tol`. Rien quand le profil est incomplet ou que G < `cheat.completeFrom`
 * (l'écart reste visible). Le facteur de portion des seuls repas ajoutés ramène ensuite le jour à sa demande (`readDays`). Modifie `plan` en place.
 */
export function completeCheatDay(ctx, plan, index) {
  const day = plan.days[index];
  const gap = cheatGap(ctx, day);
  if (gap === null || gap < ctx.config.cheat.completeFrom) return;
  const { config } = ctx;
  const limit = gap * (1 - config.planner.optionalLast.tol);
  const ordinary = { active: day.active, cheat: false }; // pools d'un jour ordinaire de même activité : seuils numériques, repas hors blocs cheat
  const state = stateOf(ctx, plan, index);
  const rng = mulberry32(mixSeed(day.seed, 0xc4ea7));
  const taken = new Set();
  const foods = new Set(state.foods);
  const weight = mealWeight(config, state, foods);
  let offalLeft = Math.max(0, config.planner.rules.maxOffalPerWeek - state.offal);
  let salmonLeft = Math.max(0, config.planner.rules.maxSalmonMeals - state.salmon);
  let repeatsLeft = state.repeatsLeft;
  let added = 0;
  const picks = [];
  for (const slot of completionSlots(ctx, day)) {
    const pool = poolFor(ctx, ordinary, slot, { counts: state.counts, taken, repeatsLeft, offalLeft, salmonLeft, repeat: false, numeric: true }).filter((m) => added + m.totals.kcal <= limit);
    if (!pool.length) continue;
    const meal = pickWeighted(rng, pool, weight);
    picks.push([slot, meal.id]);
    taken.add(meal.id);
    added += meal.totals.kcal;
    if (isOffal(meal, config)) offalLeft -= 1;
    if (isSalmon(meal, config)) salmonLeft -= 1;
    if (state.counts.has(meal.id)) repeatsLeft -= 1;
    for (const id of foodIdsOf(meal)) foods.add(id);
  }
  const order = slotOrder(ctx, day);
  const rank = (slot) => { const i = order.indexOf(slot); return i < 0 ? order.length : i; };
  day.meals = [...day.meals.filter(([slot]) => slot === SLOT.cheat), ...picks].sort((a, b) => rank(a[0]) - rank(b[0]));
}
