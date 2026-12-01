// src/planner/view.js — lecture complète d'un planning (tout est dérivé, rien n'est stocké).
// Entrées : `ctx` (repas, config, profil, semaine) et un planning.
// Sorties : viewPlan (jours, bilan, avertissements, courses).

import { sum } from '../calc.js';
import { monthOf, withPlanMonth } from './rules.js';
import { planBalance } from './budget.js';
import { readDays } from './read.js';
import { weekMacros } from './week-macros.js';
import { auditPlan, legumeCount } from './audit.js';
import { shoppingList } from './shopping.js';

/**
 * Lecture complète d'un planning : jours (repas résolus, totaux, facteur, budget, écart), bilan de la semaine,
 * avertissements et liste de courses. Rien n'est stocké.
 */
export function viewPlan(ctx, plan) {
  const { config } = ctx;
  const p = config.planner;
  const budget = planBalance(ctx, plan); // sortie de balanceWeek : budget de chaque jour et de la semaine ; null sans profil complet
  const planAdjust = plan.adjust ?? 1;
  const days = readDays(ctx, plan, budget);
  const total = sum(days.map((d) => d.adjusted));
  const expenditure = budget ? budget.week.expenditureTotal : null;
  const balance = expenditure === null ? null : total.kcal - expenditure;
  const week = {
    total, average: total.kcal / (days.length || 1), expenditure, balance, adjust: planAdjust,
    legumes: { count: legumeCount(ctx, days), min: p.rules.minLegumeMeals },
    budgetTotal: budget ? budget.week.budgetTotal : null,
    surplus: budget ? budget.week.surplus : null, repaid: budget ? budget.week.repaid : null, unrepaid: budget ? budget.week.unrepaid : null, // surplus du cheat meal, part remboursée et part non remboursée
    macros: weekMacros(ctx, days), // bilan des macros de la semaine (manque restant : `short`), null sans profil complet
    status: balance === null ? null : Math.abs(balance) <= p.balanceTolerance * expenditure ? 'maintien' : balance > 0 ? 'surplus' : 'déficit',
  };
  const pctx = withPlanMonth(ctx, plan); // l'audit et la liste de courses lisent le mois du planning, pas celui du contexte
  return { days, week, month: monthOf(pctx), warnings: auditPlan(pctx, days, week), shopping: shoppingList(pctx, days) };
}
