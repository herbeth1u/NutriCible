// src/planner/view.js — lecture complète d'un planning (tout est dérivé, rien n'est stocké) et semaine type.
// Entrées : `ctx` (repas, config, cibles, semaine) et un planning ; days.json pour weekTypes.
// Sorties : viewPlan (jours, bilan, avertissements, courses), weekTypes.

import { sum } from '../calc.js';
import { monthOf, withPlanMonth } from './rules.js';
import { planBudgets } from './budget.js';
import { readDays } from './read.js';
import { weekMacros } from './week-macros.js';
import { auditPlan, legumeCount } from './audit.js';
import { shoppingList } from './shopping.js';

/**
 * Semaine type avec le type de journée de chaque jour : [{ label, dayType }] (days.json : week + days).
 * @param {{label:string, day:string}[]} week @param {{id:string, dayType:string}[]} days
 */
export function weekTypes(week, days) {
  const idx = new Map(days.map((d) => [d.id, d]));
  return week.map((w) => ({ label: w.label, dayType: idx.get(w.day)?.dayType ?? 'repos' }));
}

/**
 * Lecture complète d'un planning : jours (repas résolus, totaux, facteur, budget, écart), bilan de la semaine,
 * avertissements et liste de courses. Rien n'est stocké.
 */
export function viewPlan(ctx, plan) {
  const { config } = ctx;
  const p = config.planner;
  const budgets = planBudgets(ctx, plan);
  const planAdjust = plan.adjust ?? 1;
  const days = readDays(ctx, plan, budgets);
  const total = sum(days.map((d) => d.adjusted));
  const expenditure = ctx.targets ? days.reduce((s, d) => s + (d.target?.expenditure ?? 0), 0) : null;
  const balance = expenditure === null ? null : total.kcal - expenditure;
  const week = {
    total, average: total.kcal / (days.length || 1), expenditure, balance, adjust: planAdjust,
    legumes: { count: legumeCount(ctx, days), min: p.rules.minLegumeMeals },
    budgetTotal: budgets ? budgets.reduce((a, b) => a + b, 0) : null,
    macros: weekMacros(ctx, days), // bilan des macros de la semaine (manque restant : `short`), null sans profil complet
    status: balance === null ? null : Math.abs(balance) <= p.balanceTolerance * expenditure ? 'maintien' : balance > 0 ? 'surplus' : 'déficit',
  };
  const pctx = withPlanMonth(ctx, plan); // l'audit et la liste de courses lisent le mois du planning, pas celui du contexte
  return { days, week, month: monthOf(pctx), warnings: auditPlan(pctx, days, week), shopping: shoppingList(pctx, days) };
}
