// src/planner/view.js — lecture complète d'un planning (tout est dérivé, rien n'est stocké) et semaine type.
// Entrées : `ctx` (repas, config, cibles, semaine) et un planning ; days.json pour weekTypes et referenceKcal.
// Sorties : viewPlan (jours, bilan, avertissements, courses), weekTypes, referenceKcal.

import { add, fitFactor, scale, sum } from '../calc.js';
import { clampFactor } from '../day.js';
import { tweakedMeal, tweakLimits } from '../tweaks.js';
import { dayTypeOf, isFixedType, mealIndex, monthOf, withPlanMonth } from './rules.js';
import { planBudgets } from './budget.js';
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

/** kcal d'une journée type de chaque type (référence pour choisir quand le profil n'est pas renseigné : aucune donnée personnelle). */
export function referenceKcal(days, mealIdx) {
  const out = {};
  for (const d of days) {
    if (d.dayType in out) continue;
    out[d.dayType] = d.items.reduce((s, [id, f]) => s + (mealIdx.get(id)?.totals.kcal ?? 0) * f, 0);
  }
  return out;
}

/**
 * Lecture complète d'un planning : jours (repas résolus, totaux, facteur, budget, écart), bilan de la semaine,
 * avertissements et liste de courses. Rien n'est stocké.
 */
export function viewPlan(ctx, plan) {
  const { config } = ctx;
  const p = config.planner;
  const idx = mealIndex(ctx);
  const budgets = planBudgets(ctx, plan);
  const planAdjust = plan.adjust ?? 1;
  const macros = (list) => sum(list.filter((it) => it.meal && !it.meal.incomplete).map((it) => it.meal.totals));
  // Les retouches stockées s'appliquent même quand `tune.enabled` est faux (l'interrupteur arrête le calcul, il ne réécrit pas un planning).
  const limits = tweakLimits(config);
  const days = plan.days.map((d, i) => {
    const dt = dayTypeOf(config, d.dayType);
    const fixed = isFixedType(config, d.dayType);
    // Retouches du jour par repas : (créneau, repas) → [ligne, aliment, grammes][]. Seules les valides à la lecture sont gardées (tweakedMeal).
    const tw = new Map();
    for (const [slot, id, line, foodId, grams] of d.tweaks ?? []) {
      const key = `${slot}\u0000${id}`;
      if (!tw.has(key)) tw.set(key, []);
      tw.get(key).push([line, foodId, grams]);
    }
    const resolve = ([slot, id]) => {
      const recipe = idx.get(id) ?? null;
      const meal = recipe && tw.has(`${slot}\u0000${id}`) ? tweakedMeal(recipe, tw.get(`${slot}\u0000${id}`), limits) : recipe;
      const item = { slot, id, meal };
      if (meal?.tweaks) item.tweaks = meal.tweaks; // absent pour un repas non retouché
      return item;
    };
    const items = d.meals.map(resolve);
    const removedItems = (d.removed ?? []).map(resolve); // un repas retiré reste retouché : il compte pour le facteur de départ
    const totals = macros(items); // apports : repas présents seulement
    const basis = add(totals, macros(removedItems)); // base du facteur : repas retirés encore existants compris
    const budget = budgets ? budgets[i] : null;
    const base = fixed || budget === null ? 1 : fitFactor(basis.kcal, budget, p.step);
    const dayAdjust = d.adjust ?? 1;
    const mult = fixed ? 1 : planAdjust * dayAdjust;
    // Même arrondi (0,01) et mêmes bornes que « Ma journée » (day.js) : « Ajouter à Ma journée » retrouve exactement ce facteur.
    const factor = fixed ? 1 : clampFactor(base * mult);
    const adjusted = scale(totals, factor);
    return {
      index: i, label: d.label, dayType: dt, fixed, items, removedItems, totals, basis, base, adjust: dayAdjust, mult, factor, adjusted, budget,
      target: ctx.targets?.[d.dayType] ?? null, delta: budget === null ? null : adjusted.kcal - budget, // toujours par rapport à la cible de maintien
    };
  });
  const total = sum(days.map((d) => d.adjusted));
  const expenditure = ctx.targets ? days.reduce((s, d) => s + (d.target?.expenditure ?? 0), 0) : null;
  const balance = expenditure === null ? null : total.kcal - expenditure;
  const week = {
    total, average: total.kcal / (days.length || 1), expenditure, balance, adjust: planAdjust,
    legumes: { count: legumeCount(ctx, days), min: p.rules.minLegumeMeals },
    budgetTotal: budgets ? budgets.reduce((a, b) => a + b, 0) : null,
    status: balance === null ? null : Math.abs(balance) <= p.balanceTolerance * expenditure ? 'maintien' : balance > 0 ? 'surplus' : 'déficit',
  };
  const pctx = withPlanMonth(ctx, plan); // l'audit et la liste de courses lisent le mois du planning, pas celui du contexte
  return { days, week, month: monthOf(pctx), warnings: auditPlan(pctx, days, week), shopping: shoppingList(pctx, days) };
}
