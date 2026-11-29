// src/calc/totals.js — totaux d'une journée, facteur de portion, bilan hebdomadaire d'une semaine type.
// Entrées : des repas résolus (index par identifiant), les journées types, les cibles du profil.
// Sorties : dayTotals, fitFactor, weekReport.

import { add, scale, sum, zero } from './macros.js';

// ---------------------------------------------------------------- journées et semaine
/**
 * items : [{ meal: id, factor, resolved? }] → total des repas complets ; missing : repas introuvables ou incomplets.
 * `resolved` (facultatif) : le repas déjà résolu à utiliser, retouché par exemple (voir `withQuantities`) ; il passe avant l'index.
 */
export function dayTotals(items, mealIdx) {
  let totals = zero();
  const missing = [];
  for (const it of items) {
    const m = it.resolved ?? mealIdx.get(it.meal);
    if (!m || m.incomplete) { missing.push(it.meal); continue; }
    totals = add(totals, scale(m.totals, it.factor ?? 1));
  }
  return { totals, missing };
}

/** Facteur de portion global (par pas de `step`, 0,01 dans config.planner.step) pour atteindre la cible kcal. */
export function fitFactor(total, target, step = 0.01) {
  if (!(total > 0) || !(target > 0)) return 1;
  const f = Math.round(target / total / step) * step;
  return Math.min(2, Math.max(0.5, Math.round(f * 100) / 100));
}

/** Bilan hebdomadaire d'une semaine type : apports (journées types) contre dépenses (profil). */
export function weekReport(week, days, mealIdx, targets, dayTypes) {
  const dayIdx = new Map(days.map((d) => [d.id, d]));
  const rows = week.map((w) => {
    const day = dayIdx.get(w.day);
    const { totals } = dayTotals(day.items.map(([meal, factor]) => ({ meal, factor })), mealIdx);
    const target = targets?.[day.dayType] ?? null;
    return { label: w.label, day, dayType: dayTypes.find((d) => d.id === day.dayType), totals, target, delta: target ? totals.kcal - target.kcal : null };
  });
  const total = sum(rows.map((r) => r.totals));
  const known = rows.every((r) => r.target);
  const expenditure = known ? rows.reduce((s, r) => s + r.target.expenditure, 0) : null;
  return { rows, total, expenditure, balance: known ? total.kcal - expenditure : null, average: total.kcal / (rows.length || 1) };
}
