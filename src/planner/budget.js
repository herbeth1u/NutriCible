// src/planner/budget.js — budget kcal de chaque jour, bornes des ajustements de portions, copie d'un planning.
// Entrées : `ctx` (cibles, config) et un planning ; un ajustement à borner (`config.planner.adjust`).
// Sorties : planBudgets, clampAdjust, clampAdjustWith (publics) ; clonePlan (interne au dossier).

import { weekBudget } from '../week.js';
import { isFixedType, mealIndex } from './rules.js';

/**
 * Budget kcal de chaque jour (somme = dépense de la semaine : maintien). Un jour fixe garde ses kcal (cheat meal) ; les autres
 * se partagent le reste au prorata de leur cible, jamais sous `floor` × leur dépense. null sans profil complet.
 */
export function planBudgets(ctx, plan) {
  if (!ctx.targets) return null;
  const idx = mealIndex(ctx);
  const rows = plan.days.map((d) => {
    const t = ctx.targets[d.dayType];
    const fixed = isFixedType(ctx.config, d.dayType);
    // Jour fixe : ses kcal sont celles de tous ses repas, retirés compris (retirer le cheat meal ne déplace pas les autres budgets).
    const kcal = fixed ? [...d.meals, ...(d.removed ?? [])].reduce((s, [, id]) => s + (idx.get(id)?.totals.kcal ?? 0), 0) : 0;
    return { expenditure: t.expenditure, target: t.kcal, fixed, fixedKcal: kcal > 0 ? kcal : t.kcal };
  });
  return weekBudget(rows, { floor: ctx.config.planner.floor });
}

export const clonePlan = (plan) => ({
  ...plan,
  days: plan.days.map((d) => {
    const c = { ...d, meals: d.meals.map((m) => [...m]), removed: (d.removed ?? []).map((m) => [...m]) };
    if (d.tweaks) c.tweaks = d.tweaks.map((t) => [...t]); // copie profonde : « Annuler » restaure l'état d'avant
    return c;
  }),
});

const snap = (v, step) => Math.round(Math.round(v / step) * step * 1e6) / 1e6;
/** Borne un ajustement (`scope` : 'week' ou 'day') aux plages de `adjust` (config.planner.adjust), au pas près. */
export function clampAdjustWith(adjust, scope, v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 1;
  const { min, max } = adjust[scope];
  return Math.min(max, Math.max(min, snap(n, adjust.step)));
}
export const clampAdjust = (config, scope, v) => clampAdjustWith(config.planner.adjust, scope, v);
