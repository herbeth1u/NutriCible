// src/planner/usage.js — repas de la semaine qui contiennent un aliment (modale « Où est-il ? » de la liste de courses).
// Entrées : les jours lus par viewPlan (les mêmes que shoppingList) et l'identifiant d'un aliment ou d'un ingrédient interne.
// Sorties : foodUsage.

import { shopQty } from './shopping.js';

/**
 * Repas de la semaine qui contiennent `foodId`, triés par jour puis par rang dans le jour. Une ligne par repas, même si le repas porte deux lignes du même aliment
 * (`lines` les détaille : rang de la ligne, rang parmi les lignes d'aliment `foodIndex` (comme `SubstituteDialog`, null pour un ingrédient interne), quantité d'achat).
 * Comme la liste de courses, ignore un repas introuvable, incomplet ou cheat meal ; un repas retiré n'est pas dans `d.items`.
 * Quantités en cru à la portion du jour (`shopQty`) : leur somme est la quantité de l'entrée de la liste de courses.
 */
export function foodUsage(days, foodId) {
  const rows = [];
  days.forEach((d, dayIndex) => {
    d.items.forEach((it, mealIndex) => {
      if (!it.meal || it.meal.incomplete || it.meal.cheat) return;
      const lines = [];
      let foodIndex = 0;
      let state = null;
      it.meal.lines.forEach((l, lineIndex) => {
        const rank = l.kind === 'food' ? foodIndex : null; // null pour un ingrédient interne : il n'est pas un aliment du repas
        if (l.kind === 'food') foodIndex += 1;
        if (l.id !== foodId || l.missing || !l.food) return;
        const q = shopQty(l, it.factor ?? d.factor);
        state = q.state;
        lines.push({ lineIndex, foodIndex: rank, qty: q.qty });
      });
      if (!lines.length) return;
      rows.push({
        dayIndex, dayLabel: d.label, mealIndex, slot: it.slot, mealId: it.meal.id, meal: it.meal,
        kcal: it.meal.totals.kcal * (it.factor ?? d.factor), qty: lines.reduce((n, l) => n + l.qty, 0), state, tweaked: !!it.tweaks, lines,
      });
    });
  });
  return rows;
}
