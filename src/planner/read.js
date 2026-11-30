// src/planner/read.js — lecture des jours d'un planning (repas résolus et retouchés, totaux, facteur de portion, budget, écart).
// Entrées : `ctx` (repas, config, cibles), un planning et les budgets de ses jours (`planBudgets`, null sans profil).
// Sorties : readDays (partagée par viewPlan et par le bilan des macros de la semaine).

import { add, fitFactor, scale, sum } from '../calc.js';
import { clampFactor } from '../day.js';
import { tweakedMeal, tweakLimits } from '../tweaks.js';
import { dayTypeOf, isFixedType, mealIndex } from './rules.js';

/** Jours lus : repas résolus (retouchés), totaux, facteur, budget, écart. Rien n'est stocké. */
export function readDays(ctx, plan, budgets) {
  const { config } = ctx;
  const p = config.planner;
  const idx = mealIndex(ctx);
  const planAdjust = plan.adjust ?? 1;
  const macros = (list) => sum(list.filter((it) => it.meal && !it.meal.incomplete).map((it) => it.meal.totals));
  // Les retouches stockées s'appliquent même quand `tune.enabled` est faux (l'interrupteur arrête le calcul, il ne réécrit pas un planning).
  const limits = tweakLimits(config);
  return plan.days.map((d, i) => {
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
}
