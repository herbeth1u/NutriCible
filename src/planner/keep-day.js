// src/planner/keep-day.js — changement des calories actives d'un jour sans refaire ses repas quand ce n'est pas nécessaire.
// Entrées : `ctx`, un planning, l'index du jour et ses nouvelles calories actives.
// Sorties : keepDay (interne au dossier) : le planning modifié, ou null quand le jour doit être tiré de nouveau.

import { mixSeed, uint } from './rng.js';
import { optionalSlots, slotsFor, withPlanMonth } from './rules.js';
import { partsOf } from './batch.js';
import { baseFilter, poolFor, stateOf } from './pool.js';
import { drawDay } from './draw.js';
import { clonePlan, planBudgets } from './budget.js';
import { tuneDayInPlan } from './tune.js';
import { viewPlan } from './view.js';

const EPS = 1e-6;
/** Avertissements (hors information) d'une lecture, sous forme de clés « jour|code » : le changement n'en crée aucun de nouveau. */
const warnKeys = (view) => new Set(view.warnings.filter((w) => w.level !== 'info').map((w) => `${w.day ?? ''}|${w.code}`));
const lackOf = (d) => (d.target ? Math.max(0, d.target.protein.min - d.adjusted.protein) : 0);

/**
 * Change les calories actives d'un jour ordinaire en gardant ses repas : un repas reste tant que son créneau existe encore et qu'il reste admis par les
 * seuils numériques (un repas qui ne l'était déjà plus, par exemple choisi à la main, reste). Les créneaux qui disparaissent ou dont le repas n'est plus
 * admis sont tirés de nouveau, ainsi que ceux qui apparaissent (ou deviennent obligatoires) ; les repas retirés à la main le restent. Les retouches de
 * quantités du jour sont recalculées sur son nouveau budget, l'ajustement du jour est gardé. Les parts d'un plat en plusieurs fois du jour restent tant que leur
 * créneau existe ; sinon elles disparaissent et l'audit signale le paquet incomplet (donc le jour est tiré de nouveau).
 * Retourne null (le jour sera tiré de nouveau) pour un jour de cheat meal, sans réglage `planner.keep`, ou si le résultat est moins bon : facteur de portion
 * hors de `keep.factorMin`–`keep.factorMax`, protéines plus loin de leur minimum qu'avant, ou avertissement qui n'existait pas.
 */
export function keepDay(ctx, plan, index, active, { seed } = {}) {
  const keep = ctx.config.planner.keep;
  const before = plan.days[index];
  if (!keep || !before || before.cheat) return null;
  const pctx = withPlanMonth(ctx, plan);
  const next = clonePlan(plan);
  const day = next.days[index];
  day.active = active;
  const oldSlots = slotsFor(pctx, before);
  const newSlots = slotsFor(pctx, day);
  const optional = new Set(optionalSlots(pctx, day));
  const state = stateOf(pctx, next, index); // l'état de la semaine sans ce jour : le même avant et après
  const filter = baseFilter(pctx, state);
  const parts = partsOf(pctx, day); // les parts du jour qui gardent un créneau (day.active est déjà le nouveau)
  const admitted = (d, slot, id) => poolFor(pctx, d, slot, filter).some((m) => m.id === id);
  const kept = new Map();
  const dropped = new Set();
  for (const [slot, id] of before.meals) {
    if (!newSlots.includes(slot)) continue;
    if (parts[slot] === id) { kept.set(slot, id); continue; }
    if (admitted(before, slot, id) && !admitted(day, slot, id)) dropped.add(slot); else kept.set(slot, id);
  }
  const removed = new Set((before.removed ?? []).map(([slot]) => slot));
  const toFill = newSlots.filter((s) => !kept.has(s) && !removed.has(s) && (dropped.has(s) || !oldSlots.includes(s) || !optional.has(s)));
  const budget = planBudgets(pctx, next)?.[index] ?? null;
  let fresh = new Map();
  if (toFill.length) {
    const legume = state.legume < pctx.config.planner.rules.minLegumeMeals;
    const draw = drawDay(pctx, { ...day, meals: [] }, seed === undefined ? mixSeed(day.seed, 2) : uint(seed), state, { budget, legume, pinned: parts });
    fresh = new Map(draw.map(([slot, id]) => [slot, id]));
  }
  day.meals = newSlots.map((slot) => [slot, kept.get(slot) ?? fresh.get(slot)]).filter(([, id]) => id);
  day.removed = (before.removed ?? []).filter(([slot]) => newSlots.includes(slot));
  delete day.tweaks;
  tuneDayInPlan(pctx, next, index, budget);
  const old = viewPlan(ctx, plan);
  const now = viewPlan(ctx, next);
  const d = now.days[index];
  if (d.factor < keep.factorMin - EPS || d.factor > keep.factorMax + EPS) return null;
  if (lackOf(d) > lackOf(old.days[index]) + EPS) return null;
  const known = warnKeys(old);
  for (const k of warnKeys(now)) if (!known.has(k)) return null;
  return next;
}
