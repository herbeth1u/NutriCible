// src/calc/totals.js — totaux d'une journée et facteur de portion.
// Entrées : des repas résolus (index par identifiant).
// Sorties : dayTotals, fitFactor.

import { add, scale, zero } from './macros.js';

// ---------------------------------------------------------------- journées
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
