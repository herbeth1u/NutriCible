// src/planner/draw.js — tirage des repas d'un jour : niveaux de relâchement, tentatives, score, meilleur tirage gardé.
// Entrées : le contexte `ctx`, un jour { active, cheat }, une graine, l'état de la semaine, le budget et les exigences du jour.
// Sorties : drawDay, mealWeight (internes au dossier) : couples [créneau, identifiant de repas] ; poids de tirage d'un repas.

import { fitFactor, scale, sum } from '../calc.js';
import { mulberry32, pickOne, pickWeighted } from './rng.js';
import { NEEDS, activeOf, foodIdsOf, isLongDay, isOffal, isSalmon, mealIndex, optionalSlots, slotsFor } from './rules.js';
import { dayTarget } from './budget.js';
import { poolFor } from './pool.js';

// Du plus strict au plus souple : on ne relâche une règle que si la précédente est impossible à tenir.
// Les filtres numériques (`numeric`, voir `byThresholds` de pool.js) se relâchent d'abord, puis les plafonds de répétition (dernier recours), puis les légumineuses du jour
// (si le jour doit en contenir), puis un créneau peut rester vide. Les plafonds d'abats et de saumon ne se relâchent jamais.
const LEVELS = [
  { needs: ['legume'], numeric: true, repeat: false },
  { needs: ['legume'], numeric: false, repeat: false },
  { needs: ['legume'], numeric: false, repeat: true },
  { needs: [], numeric: false, repeat: true, partial: true },
];

/** Kcal visées du jour : son budget, ou à défaut le repos générique + ses calories actives (profil incomplet : aucune donnée personnelle). */
const goalOf = (ctx, day, budget) => budget ?? ctx.config.planner.fallbackRestKcal + activeOf(day);

/**
 * Poids de tirage d'un repas dans un pool : (`reuseWeight` si le repas est déjà dans la semaine, sinon 1) × exp(`ingredientAffinity` × part de ses
 * aliments déjà dans la semaine ou déjà pris ce jour-là, `foods`). Un cheat meal est un bloc de macros saisies : ni aliments ni répétition à favoriser.
 */
export const mealWeight = (config, state, foods, cheat = false) => (m) => {
  if (cheat) return 1;
  const v = config.planner.variety;
  const ids = foodIdsOf(m);
  const share = ids.length ? ids.filter((id) => foods.has(id)).length / ids.length : 0;
  return (state.counts.has(m.id) ? v.reuseWeight : 1) * Math.exp(v.ingredientAffinity * share);
};

/**
 * Un tirage : exigence d'abord (légumineuses), puis les autres créneaux obligatoires, puis les créneaux optionnels (`opt`).
 * null si impossible à ce niveau. Les exigences ne sont portées que par des créneaux obligatoires (un créneau optionnel peut être omis).
 * `pins` : repas imposés du jour [créneau, repas] (parts d'un plat en plusieurs fois), posés avant tout tirage et jamais relâchés par les niveaux ; ils comptent
 * dans les plafonds, les aliments du jour et la marge des créneaux optionnels (un créneau optionnel imposé n'est donc jamais omis).
 * `opt` = { names, order, goal, tol } : créneaux optionnels du jour, ordre de décision, kcal visées du jour (null = aucune borne) et marge.
 * Chaque créneau optionnel est décidé à son tour d'après la marge `goal × (1 + tol) − kcal déjà tirées` : le dernier de `order` saute en premier.
 * Le choix dans un pool est pondéré (`mealWeight`).
 */
function attempt(ctx, day, slots, rng, state, lv, needs, opt = null, pins = []) {
  const optional = new Set(opt?.names ?? []);
  const { config } = ctx;
  const cheat = day.cheat === true;
  const picks = new Array(slots.length).fill(null);
  const taken = new Set();
  const foods = new Set(state.foods);
  let offalLeft = Math.max(0, config.planner.rules.maxOffalPerWeek - state.offal);
  let salmonLeft = Math.max(0, config.planner.rules.maxSalmonMeals - state.salmon);
  let repeatsLeft = state.repeatsLeft;
  const filter = () => ({ counts: state.counts, taken, repeatsLeft, offalLeft, salmonLeft, repeat: lv.repeat, numeric: lv.numeric });
  const take = (i, meal) => {
    picks[i] = meal;
    taken.add(meal.id);
    if (isOffal(meal, config)) offalLeft -= 1;
    if (isSalmon(meal, config)) salmonLeft -= 1;
    if (!cheat && state.counts.has(meal.id)) repeatsLeft -= 1;
    for (const id of foodIdsOf(meal)) foods.add(id);
  };
  const weight = mealWeight(config, state, foods, cheat);
  for (const [slot, meal] of pins) take(slots.indexOf(slot), meal);
  for (const n of needs) {
    const pred = (m) => NEEDS[n](m, config);
    if (picks.some((p) => p && pred(p))) continue; // déjà tenue par un repas tiré pour une autre exigence
    const options = [];
    slots.forEach((s, i) => {
      if (picks[i] || optional.has(s)) return;
      const pool = poolFor(ctx, day, s, filter(), pred);
      if (pool.length) options.push([i, pool]);
    });
    if (!options.length) return null;
    const [i, pool] = pickOne(rng, options);
    take(i, pickWeighted(rng, pool, weight));
  }
  for (let i = 0; i < slots.length; i += 1) {
    if (picks[i] || optional.has(slots[i])) continue;
    const pool = poolFor(ctx, day, slots[i], filter());
    if (!pool.length) { if (lv.partial) continue; return null; }
    take(i, pickWeighted(rng, pool, weight));
  }
  for (const name of opt?.order ?? []) {
    const i = slots.indexOf(name);
    if (i < 0 || picks[i]) continue;
    let pool = poolFor(ctx, day, name, filter());
    if (opt.goal > 0) {
      const margin = opt.goal * (1 + opt.tol) - picks.reduce((s, m) => s + (m ? m.totals.kcal : 0), 0);
      pool = pool.filter((m) => m.totals.kcal <= margin);
    }
    if (pool.length) take(i, pickWeighted(rng, pool, weight)); // aucun candidat : créneau omis
  }
  return picks;
}

/** Plus le score est bas, mieux c'est : portion proche de ×1, protéines dans la fourchette (poids `score.proteinLong` les jours longs), fibres vers la cible. */
function scoreDay(ctx, day, picked, budget) {
  const total = sum(picked.map((m) => m.totals));
  const goal = goalOf(ctx, day, budget);
  if (!(goal > 0) || !(total.kcal > 0)) return 0;
  const p = ctx.config.planner;
  let s = Math.abs(total.kcal / goal - 1);
  const t = budget != null ? dayTarget(ctx, day, budget) : null;
  if (t) {
    const adj = scale(total, fitFactor(total.kcal, budget, p.step));
    const prot = adj.protein < t.protein.min ? (t.protein.min - adj.protein) / t.protein.min : adj.protein > t.protein.max ? (adj.protein - t.protein.max) / t.protein.max : 0;
    const wProt = isLongDay(ctx, day) ? p.score.proteinLong ?? p.score.protein : p.score.protein; // jour long : les gros repas poussent les protéines au-dessus du maximum
    s += wProt * prot + p.score.fiber * Math.max(0, (t.fiber - adj.fiber) / t.fiber);
  }
  return s;
}

/**
 * Tire les repas d'un jour : `attempts` tirages comparés, le meilleur est gardé (score calculé sur les repas réellement présents, sans
 * pénalité d'omission). `legume` : le jour doit contenir un repas à légumineuses (jamais exigé un jour
 * de cheat meal). Les créneaux optionnels (`optionalSlots`) sont décidés après les autres, dans l'ordre de `optionalLast.priority`.
 * `pinned` : { créneau: identifiant de repas } imposés au jour (parts d'un plat en plusieurs fois, `planBatches`) ; un créneau que le jour n'a pas est ignoré.
 * @returns {[string, string][]} couples [créneau, identifiant de repas], dans l'ordre des créneaux ; un créneau omis est absent
 */
export function drawDay(ctx, day, seed, state, { budget = null, legume = false, pinned = null } = {}) {
  const { config } = ctx;
  const slots = slotsFor(ctx, day);
  const cheat = day.cheat === true;
  const rng = mulberry32(seed);
  const idx = pinned ? mealIndex(ctx) : null;
  const pins = pinned && !cheat ? Object.entries(pinned).map(([slot, id]) => [slot, idx.get(id)]).filter(([slot, m]) => m && slots.includes(slot)) : [];
  const names = optionalSlots(ctx, day);
  const last = config.planner.optionalLast;
  const opt = names.length && last ? { names, order: last.priority.filter((n) => names.includes(n)), goal: goalOf(ctx, day, budget), tol: last.tol } : null;
  for (const lv of LEVELS) {
    const needs = lv.needs.filter(() => legume && !cheat);
    let best = null;
    for (let a = 0; a < (cheat ? 1 : config.planner.attempts); a += 1) {
      const picks = attempt(ctx, day, slots, rng, state, lv, needs, opt, pins);
      if (!picks) continue;
      const score = scoreDay(ctx, day, picks.filter(Boolean), budget);
      if (!best || score < best.score) best = { picks, score };
    }
    if (best) return best.picks.map((m, i) => (m ? [slots[i], m.id] : null)).filter(Boolean);
  }
  return [];
}
