// src/planner/draw.js — tirage des repas d'un jour : niveaux de relâchement, tentatives, score, meilleur tirage gardé.
// Entrées : le contexte `ctx`, un type de journée, une graine, l'état de la semaine, le budget et les exigences du jour.
// Sorties : drawDay (interne au dossier) : couples [créneau, identifiant de repas].

import { fitFactor, scale, sum } from '../calc.js';
import { mulberry32, pickOne, pickWeighted } from './rng.js';
import { NEEDS, activeOf, foodIdsOf, isFixedType, isLongDay, isOffal, optionalSlots, slotsFor } from './rules.js';
import { poolFor } from './pool.js';

// Du plus strict au plus souple : on ne relâche une règle que si la précédente est impossible à tenir.
// Les filtres numériques (`numeric`, voir `byThresholds` de pool.js) se relâchent d'abord, puis les plafonds de répétition (dernier recours), puis le saumon du jour,
// puis les légumineuses du jour (si le jour doit en contenir), puis un créneau peut rester vide.
const LEVELS = [
  { needs: ['salmon', 'legume'], numeric: true, repeat: false },
  { needs: ['salmon', 'legume'], numeric: false, repeat: false },
  { needs: ['salmon', 'legume'], numeric: false, repeat: true },
  { needs: ['legume'], numeric: false, repeat: true },
  { needs: [], numeric: false, repeat: true, partial: true },
];

/** Kcal visées du jour : son budget, ou à défaut le repos générique + ses calories actives (profil incomplet : aucune donnée personnelle). */
const goalOf = (ctx, dt, budget) => budget ?? ctx.config.planner.fallbackRestKcal + activeOf(ctx, dt);

/**
 * Un tirage : exigences d'abord (saumon, légumineuses), puis les autres créneaux obligatoires, puis les créneaux optionnels (`opt`).
 * null si impossible à ce niveau. Les exigences ne sont portées que par des créneaux obligatoires (un créneau optionnel peut être omis).
 * `opt` = { names, order, goal, tol } : créneaux optionnels du jour, ordre de décision, kcal visées du jour (null = aucune borne) et marge.
 * Chaque créneau optionnel est décidé à son tour d'après la marge `goal × (1 + tol) − kcal déjà tirées` : le dernier de `order` saute en premier.
 * Le choix dans un pool est pondéré : poids = (`reuseWeight` si le repas est déjà dans la semaine, sinon 1)
 * × exp(`ingredientAffinity` × part de ses aliments déjà dans la semaine ou déjà pris ce jour-là).
 */
function attempt(ctx, dt, slots, rng, state, lv, needs, opt = null) {
  const optional = new Set(opt?.names ?? []);
  const { config } = ctx;
  const v = config.planner.variety;
  const fixed = isFixedType(config, dt.id);
  const picks = new Array(slots.length).fill(null);
  const taken = new Set();
  const foods = new Set(state.foods);
  let offalLeft = Math.max(0, config.planner.rules.maxOffalPerWeek - state.offal);
  let repeatsLeft = state.repeatsLeft;
  const filter = () => ({ counts: state.counts, taken, repeatsLeft, offalLeft, repeat: lv.repeat, numeric: lv.numeric });
  const take = (i, meal) => {
    picks[i] = meal;
    taken.add(meal.id);
    if (isOffal(meal, config)) offalLeft -= 1;
    if (!fixed && state.counts.has(meal.id)) repeatsLeft -= 1;
    for (const id of foodIdsOf(meal)) foods.add(id);
  };
  const weight = (m) => {
    if (fixed) return 1; // un cheat meal est un bloc de macros saisies : ni aliments ni répétition à favoriser
    const ids = foodIdsOf(m);
    const share = ids.length ? ids.filter((id) => foods.has(id)).length / ids.length : 0;
    return (state.counts.has(m.id) ? v.reuseWeight : 1) * Math.exp(v.ingredientAffinity * share);
  };
  for (const n of needs) {
    const pred = (m) => NEEDS[n](m, config);
    if (picks.some((p) => p && pred(p))) continue; // déjà tenue par un repas tiré pour une autre exigence
    const options = [];
    slots.forEach((s, i) => {
      if (picks[i] || optional.has(s)) return;
      const pool = poolFor(ctx, dt, s, filter(), pred);
      if (pool.length) options.push([i, pool]);
    });
    if (!options.length) return null;
    const [i, pool] = pickOne(rng, options);
    take(i, pickWeighted(rng, pool, weight));
  }
  for (let i = 0; i < slots.length; i += 1) {
    if (picks[i] || optional.has(slots[i])) continue;
    const pool = poolFor(ctx, dt, slots[i], filter());
    if (!pool.length) { if (lv.partial) continue; return null; }
    take(i, pickWeighted(rng, pool, weight));
  }
  for (const name of opt?.order ?? []) {
    const i = slots.indexOf(name);
    if (i < 0) continue;
    let pool = poolFor(ctx, dt, name, filter());
    if (opt.goal > 0) {
      const margin = opt.goal * (1 + opt.tol) - picks.reduce((s, m) => s + (m ? m.totals.kcal : 0), 0);
      pool = pool.filter((m) => m.totals.kcal <= margin);
    }
    if (pool.length) take(i, pickWeighted(rng, pool, weight)); // aucun candidat : créneau omis
  }
  return picks;
}

/** Plus le score est bas, mieux c'est : portion proche de ×1, protéines dans la fourchette (poids `score.proteinLong` les jours longs), fibres vers la cible. */
function scoreDay(ctx, dt, picked, budget) {
  const total = sum(picked.map((m) => m.totals));
  const goal = goalOf(ctx, dt, budget);
  if (!(goal > 0) || !(total.kcal > 0)) return 0;
  const p = ctx.config.planner;
  let s = Math.abs(total.kcal / goal - 1);
  const t = budget != null ? ctx.targets?.[dt.id] : null;
  if (t) {
    const adj = scale(total, fitFactor(total.kcal, budget, p.step));
    const prot = adj.protein < t.protein.min ? (t.protein.min - adj.protein) / t.protein.min : adj.protein > t.protein.max ? (adj.protein - t.protein.max) / t.protein.max : 0;
    const wProt = isLongDay(ctx, dt) ? p.score.proteinLong ?? p.score.protein : p.score.protein; // jour long : les gros repas poussent les protéines au-dessus du maximum
    s += wProt * prot + p.score.fiber * Math.max(0, (t.fiber - adj.fiber) / t.fiber);
  }
  return s;
}

/**
 * Tire les repas d'un jour : `attempts` tirages comparés, le meilleur est gardé (score calculé sur les repas réellement présents, sans
 * pénalité d'omission). `salmon` et `legume` : le jour doit contenir un repas au saumon, un repas à légumineuses (jamais exigé un jour
 * fixe). Les créneaux optionnels (`optionalSlots`) sont décidés après les autres, dans l'ordre de `optionalLast.priority`.
 * @returns {[string, string][]} couples [créneau, identifiant de repas], dans l'ordre des créneaux ; un créneau omis est absent
 */
export function drawDay(ctx, dt, seed, state, { budget = null, salmon = false, legume = false } = {}) {
  const { config } = ctx;
  const slots = slotsFor(ctx, dt);
  const fixed = isFixedType(config, dt.id);
  const rng = mulberry32(seed);
  const names = optionalSlots(ctx, dt);
  const last = config.planner.optionalLast;
  const opt = names.length && last ? { names, order: last.priority.filter((n) => names.includes(n)), goal: goalOf(ctx, dt, budget), tol: last.tol } : null;
  for (const lv of LEVELS) {
    const needs = lv.needs.filter((n) => (n === 'salmon' ? salmon : legume && !fixed));
    let best = null;
    for (let a = 0; a < (fixed ? 1 : config.planner.attempts); a += 1) {
      const picks = attempt(ctx, dt, slots, rng, state, lv, needs, opt);
      if (!picks) continue;
      const score = scoreDay(ctx, dt, picks.filter(Boolean), budget);
      if (!best || score < best.score) best = { picks, score };
    }
    if (best) return best.picks.map((m, i) => (m ? [slots[i], m.id] : null)).filter(Boolean);
  }
  return [];
}
