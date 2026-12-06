// src/planner/budget.js — budget kcal de chaque jour (module balance), cibles du jour, bornes des ajustements de portions, copie d'un planning.
// Entrées : `ctx` (profil, config, repas) et un planning ; un ajustement à borner (`config.planner.adjust`).
// Sorties : planBalance, planBudgets, clampAdjust (publics) ; dayTarget, cheatKcalOf, clampAdjustWith, clonePlan (internes au dossier).

import { balanceParams, balanceWeek, dayTarget as profileDayTarget, restKcal } from '../calc.js';
import { activeOf, mealIndex } from './rules.js';

/**
 * kcal du ou des blocs cheat meal d'un jour du planning, repas retirés compris (retirer le cheat meal ne déplace pas les budgets des autres jours) ;
 * `undefined` quand le jour n'en contient aucun (la demande du jour retombe alors sur `config.cheat.kcal`).
 */
export function cheatKcalOf(ctx, day) {
  const idx = mealIndex(ctx);
  const kcal = [...day.meals, ...(day.removed ?? [])].reduce((s, [, id]) => s + (idx.get(id)?.cheat ? idx.get(id).totals.kcal : 0), 0);
  return kcal > 0 ? kcal : undefined;
}

/**
 * Budget de la semaine du planning : sortie de `balanceWeek` (jours : dépense, demande, surplus, coupe, bonus, repris, budget ; semaine : surplus,
 * remboursé, non remboursé, totaux), ou null sans profil complet (`ctx.profile`). Chaque jour apporte { active, cheat, cheatKcal } ; un planning
 * de moins de 2 jours n'a ni coupe ni bonus (budget = demande, surplus tout entier non remboursé).
 */
export function planBalance(ctx, plan) {
  if (!ctx.profile) return null;
  const rest = restKcal(ctx.profile, ctx.config.calc);
  const params = balanceParams(ctx.config);
  const days = plan.days.map((d) => ({ active: activeOf(d), cheat: d.cheat === true, cheatKcal: cheatKcalOf(ctx, d) }));
  if (days.length >= 2) return balanceWeek(days, rest, params);
  const out = days.map((d) => { const e = rest + d.active; const demand = d.cheat ? Math.max(d.cheatKcal ?? params.cheatKcal, e) : e; return { expenditure: e, demand, surplus: demand - e, cut: 0, bonus: 0, take: 0, budget: demand }; });
  const surplus = out.reduce((n, d) => n + d.surplus, 0);
  return { days: out, week: { surplus, repaid: 0, unrepaid: surplus, expenditureTotal: out.reduce((n, d) => n + d.expenditure, 0), budgetTotal: out.reduce((n, d) => n + d.budget, 0) } };
}

/** Budget kcal de chaque jour du planning (somme = dépense + surplus non remboursé), ou null sans profil complet. */
export const planBudgets = (ctx, plan) => planBalance(ctx, plan)?.days.map((d) => d.budget) ?? null;

/** Cible de macros d'un jour { active, cheat } sur `budget` kcal (la demande du jour si `budget` est null), ou null sans profil complet. */
export const dayTarget = (ctx, day, budget = null) => (ctx.profile ? profileDayTarget(day, ctx.profile, ctx.config, budget) : null);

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
