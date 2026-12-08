// src/planner/read.js — lecture des jours d'un planning (repas résolus et retouchés, totaux, facteur de portion, budget, écart).
// Entrées : `ctx` (repas, config, profil), un planning et son budget de semaine (`planBalance`, null sans profil).
// Sorties : readDays (partagée par viewPlan et par le bilan des macros de la semaine).

import { add, fitFactor, scale, sum } from '../calc.js';
import { clampFactor } from '../day.js';
import { tweakedMeal, tweakLimits } from '../tweaks.js';
import { cheatKcalOf, dayTarget } from './budget.js';
import { mealIndex } from './rules.js';

/**
 * Jours lus : repas résolus (retouchés), totaux, facteur, budget, écart. Rien n'est stocké.
 * Un jour de cheat meal garde ses blocs cheat sans retouche (macros estimées) : le facteur de départ (`base`) ne porte que sur les repas ajoutés
 * (`scaled`) et ramène le jour à son budget, bloc compris (`fixedKcal` : kcal du bloc, `cheat.kcal` s'il n'y en a aucun). Les ajustements (semaine, jour)
 * multiplient ensuite tout le jour, bloc compris : le bloc a pour facteur `mult` seul, les autres repas `base × mult`. Chaque repas lu porte son `factor`.
 */
export function readDays(ctx, plan, balance) {
  const { config } = ctx;
  const p = config.planner;
  const idx = mealIndex(ctx);
  const planAdjust = plan.adjust ?? 1;
  const macros = (list) => sum(list.filter((it) => it.meal && !it.meal.incomplete).map((it) => it.meal.totals));
  // Les retouches stockées s'appliquent même quand `tune.enabled` est faux (l'interrupteur arrête le calcul, il ne réécrit pas un planning).
  const limits = tweakLimits(config);
  return plan.days.map((d, i) => {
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
    const cheat = d.cheat === true;
    const isBlock = (it) => cheat && !!it.meal?.cheat; // bloc cheat meal : à ×1, jamais ajusté ni retouché
    const scaled = macros(items.filter((it) => !isBlock(it))); // part du jour que le facteur de portion multiplie
    const scaledBasis = add(scaled, macros(removedItems.filter((it) => !isBlock(it)))); // base du facteur : repas retirés encore existants compris
    const fixedKcal = cheat ? cheatKcalOf(ctx, d) ?? config.cheat.kcal : 0; // kcal du bloc cheat (retiré compris) : la part du budget qui n'est pas ajustée
    const day = balance?.days[i] ?? null;
    const budget = day ? day.budget : null;
    const base = budget === null ? 1 : fitFactor(scaledBasis.kcal, budget - fixedKcal, p.step);
    const dayAdjust = d.adjust ?? 1;
    const mult = planAdjust * dayAdjust;
    // Même arrondi (0,01) et mêmes bornes que « Ma journée » (day.js) : « Ajouter à Ma journée » retrouve exactement ce facteur.
    const factor = clampFactor(base * mult);
    const blockFactor = clampFactor(mult); // bloc cheat meal : l'ajustement seul, jamais le facteur de départ
    for (const it of items) it.factor = isBlock(it) ? blockFactor : factor;
    const adjusted = add(scale(macros(items.filter(isBlock)), blockFactor), scale(scaled, factor));
    return {
      index: i, label: d.label, active: d.active, cheat, items, removedItems, totals, scaled, fixedKcal, basis: add(totals, macros(removedItems)), base, adjust: dayAdjust, mult, factor, adjusted, budget,
      expenditure: day?.expenditure ?? null, demand: day?.demand ?? null, surplus: day?.surplus ?? null, cut: day?.cut ?? null, bonus: day?.bonus ?? null, take: day?.take ?? null,
      target: dayTarget(ctx, d, budget), delta: budget === null ? null : adjusted.kcal - budget, // toujours par rapport au budget du jour (cible de maintien)
    };
  });
}
