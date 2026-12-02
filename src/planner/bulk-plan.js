// src/planner/bulk-plan.js — substitution en masse dans le planning : remplace chaque occurrence d'un repas par sa variante, retouches de quantités reportées.
// Entrées : `ctx` (config pour les bornes de retouche), un planning, la liste des échanges de `bulkSwaps` (src/variants/bulk.js).
// Sorties : applyBulk. Interne au dossier planner parce qu'il utilise dropTweaksOf (via replacePlanMealAt).

import { tweakLevel, tweakLimits } from '../tweaks.js';
import { replacePlanMealAt } from './swap-plan.js';

const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Retouches du jour à reporter de l'ancien repas `fromId` (créneau `slot`) sur `toId` : [créneau, idRepas, ligne, idAliment, grammes].
 * Ligne non substituée : identique. Ligne substituée : même rapport r = grammes ÷ quantité de recette, appliqué à la nouvelle quantité et au nouvel aliment ;
 * abandonnée si ce rapport est hors bornes (forbidden). Les lignes de la variante gardent le rang de celles du repas d'origine.
 */
function carried(tweaks, slot, fromId, toId, swap, limits) {
  const out = [];
  for (const [s, id, line, foodId, grams] of tweaks) {
    if (s !== slot || id !== fromId) continue;
    const sub = swap.lines.find((l) => l.line === line);
    if (!sub) { out.push([slot, toId, line, foodId, grams]); continue; }
    if (!limits || !(sub.oldQty > 0)) continue;
    const g = round2(sub.newQty * (grams / sub.oldQty));
    if (g > 0 && Math.abs(g - sub.newQty) > 1e-9 && tweakLevel(g / sub.newQty, limits) !== 'forbidden') out.push([slot, toId, line, sub.newFoodId, g]);
  }
  return out;
}

/**
 * Remplace par rang chaque occurrence des échanges (jour, créneau et rang conservés ; repas retirés, ajustements et autres jours inchangés) et reporte
 * les retouches de quantités du jour sur la variante. Rend le même objet `plan` si rien n'a changé (aucune occurrence ne porte plus le repas attendu).
 * @param {{config:object}} ctx @param {object} plan planning stocké @param {ReturnType<import('../variants/bulk.js').bulkSwaps>} swaps
 */
export function applyBulk(ctx, plan, swaps) {
  const limits = tweakLimits(ctx.config);
  let next = plan;
  for (const swap of swaps) {
    for (const { dayIndex, mealIndex } of swap.occurrences) {
      const entry = next.days[dayIndex]?.meals[mealIndex];
      if (!entry || entry[1] !== swap.fromMealId) continue; // le rang ne porte plus le repas attendu : on ne touche à rien
      const slot = entry[0];
      const before = carried(next.days[dayIndex].tweaks ?? [], slot, swap.fromMealId, swap.toMealId, swap, limits); // relevées avant le remplacement
      const replaced = replacePlanMealAt(next, dayIndex, mealIndex, swap.toMealId);
      if (replaced === next) continue;
      next = replaced;
      const day = next.days[dayIndex]; // copie du remplacement : on peut l'écrire
      const have = new Set((day.tweaks ?? []).filter(([s, id]) => s === slot && id === swap.toMealId).map(([, , line]) => line));
      const add = before.filter((t) => !have.has(t[2]));
      if (add.length) day.tweaks = [...(day.tweaks ?? []), ...add];
    }
  }
  return next;
}
