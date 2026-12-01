// src/planner/tune.js — retouche des quantités d'un jour après le tirage, et nettoyage des retouches d'un repas.
// Entrées : `ctx` (config, profil), un jour { active, cheat }, les repas résolus du jour, son budget kcal.
// Sorties : tuneOpts, tuneDay (publics) ; tuneDayInPlan, dropTweaksOf (internes au dossier).

import { zero } from '../calc.js';
import { tweakLimits } from '../tweaks.js';
import { SLOT, mealIndex } from './rules.js';
import { dayTarget } from './budget.js';

/** Réglages de la retouche, ou null quand elle est désactivée (`enabled` faux ou bloc absent). Seule lecture de `enabled` ; `bounds` et `major` : `tweakLimits`. */
export const tuneOpts = (config) => {
  const t = tweakLimits(config);
  return t?.enabled ? t : null;
};

/** Cibles du jour relevées de `add` grammes (macro absente : inchangée). */
const biased = (t, add = {}) => ({ ...t, protein: { ...t.protein, min: t.protein.min + (add.protein ?? 0), max: t.protein.max + (add.protein ?? 0) }, carbs: t.carbs + (add.carbs ?? 0), fat: t.fat + (add.fat ?? 0), fiber: t.fiber + (add.fiber ?? 0) });

/**
 * Retouche de quantités d'un jour (descente par pas, déterministe, pure) : à chaque tour, le pas d'une seule ligne qui réduit le plus le coût
 * (écarts aux cibles du jour : kcal, protéines, glucides, lipides, fibres, plus une régularisation) ; fin quand aucun pas n'améliore le coût
 * ou à `maxIterations`. Au plus `maxTweaks` lignes distinctes sont différentes de leur quantité de recette. Les repas ne changent pas.
 * @param {object} ctx contexte du planificateur (`config`, `profile`) @param {{active:number, cheat:boolean}} day jour (aucune retouche un jour de cheat meal)
 * @param {{slot:string, meal:object|null}[]} items repas résolus du jour entier (quantités de la recette, repas non retirés)
 * @param {number|null} budget kcal du jour (`planBudgets`) : les cibles du jour sont calculées sur ce budget (`dayTarget`)
 * @param {{add?:{protein?:number, carbs?:number, fat?:number, fiber?:number}, weight?:object}|null} bias seconde passe du bilan hebdomadaire (`week-macros.js`) : `add` = grammes ajoutés
 * aux cibles du jour (protéines : minimum et maximum), `weight` = coefficient multiplicateur du poids d'une macro dans le coût
 * @returns {[string, string, number, string, number][]} [créneau, idRepas, ligne, idAliment, grammes] (vide s'il n'y a rien à retoucher)
 */
export function tuneDay(ctx, day, items, budget, bias = null) {
  const { config } = ctx;
  const t = tuneOpts(config);
  const base = budget > 0 ? dayTarget(ctx, day, budget) : null;
  const target = base && bias ? biased(base, bias.add) : base;
  if (!t || !target || !(budget > 0) || day.cheat === true) return [];
  const excluded = new Set(t.excludeCategories);
  const recoveryBounds = config.planner.activity?.recovery?.tweak;
  const tot = zero(); // totaux du jour à facteur de portion 1 : repas incomplets exclus, repas cheat inclus
  const levers = [];
  for (const { slot, meal } of items) {
    if (!meal || meal.incomplete) continue;
    for (const k of Object.keys(tot)) tot[k] += meal.totals[k];
    if (meal.cheat || excluded.has(meal.category)) continue;
    meal.lines.forEach((l, line) => {
      const rule = l.kind === 'food' && l.food && !l.missing && l.qty > 0 ? t.types[l.food.type] : null;
      if (!rule) return;
      const per = Object.fromEntries(Object.keys(tot).map((k) => [k, l.macros[k] / l.qty])); // macros par gramme, depuis la ligne
      const bounds = meal.category === SLOT.recovery && recoveryBounds ? recoveryBounds : rule; // le repas de récupération a ses propres bornes
      levers.push({ slot, meal, line, foodId: l.id, q0: l.qty, q: l.qty, per, lo: l.qty * bounds.min, hi: l.qty * bounds.max, step: rule.step });
    });
  }
  if (!levers.length) return [];
  const w = bias?.weight ? Object.fromEntries(Object.entries(t.weights).map(([k, v]) => [k, v * (bias.weight[k] ?? 1)])) : t.weights;
  const rel = (v, ref) => (ref > 0 ? v / ref : 0); // une cible nulle (glucides au plancher) ne pénalise pas
  const cost = (x, reg) => {
    const prot = x.protein < target.protein.min ? (target.protein.min - x.protein) / target.protein.min
      : x.protein > target.protein.max ? (x.protein - target.protein.max) / target.protein.max : 0; // 0 dans la fourchette
    return w.kcal * rel(x.kcal - budget, budget) ** 2
      + w.protein * prot ** 2
      + w.carbs * rel(x.carbs - target.carbs, target.carbs) ** 2
      + w.fat * rel(x.fat - target.fat, target.fat) ** 2
      + w.fiber * Math.max(0, rel(target.fiber - x.fiber, target.fiber)) ** 2 // seul un manque de fibres pénalise
      + w.reg * reg; // reg = Σ ((q − q0) / q0) ** 2 sur les leviers
  };
  const isBase = (l) => Math.abs(l.q - l.q0) < 1e-9;
  let reg = 0;
  let tweaked = 0;
  let cur = cost(tot, reg);
  const probe = {};
  for (let it = 0; it < t.maxIterations; it += 1) {
    let best = null;
    for (const l of levers) { // ordre : repas de `items`, puis lignes ; c'est l'ordre de départ
      for (const dir of [-1, 1]) { // −1 avant +1 : il fixe le départage des égalités
        let q = Math.round((l.q + dir * l.step) * 100) / 100;
        if (Math.abs(q - l.q0) < 1e-9) q = l.q0;
        if (q < l.lo - 1e-9 || q > l.hi + 1e-9 || q <= 0) continue;
        if (isBase(l) && tweaked >= t.maxTweaks) continue; // plafond de lignes : un levier à q0 ne peut pas s'ouvrir
        for (const k of Object.keys(tot)) probe[k] = tot[k] + l.per[k] * (q - l.q);
        const c = cost(probe, reg - ((l.q - l.q0) / l.q0) ** 2 + ((q - l.q0) / l.q0) ** 2);
        if (c < cur - 1e-12 && (!best || c < best.c)) best = { l, q, c }; // strictement meilleur : le premier trouvé gagne en cas d'égalité
      }
    }
    if (!best) break;
    const { l, q } = best;
    for (const k of Object.keys(tot)) tot[k] += l.per[k] * (q - l.q);
    reg += ((q - l.q0) / l.q0) ** 2 - ((l.q - l.q0) / l.q0) ** 2;
    const wasBase = isBase(l);
    l.q = q;
    if (wasBase) tweaked += 1; else if (isBase(l)) tweaked -= 1;
    cur = best.c;
  }
  return levers.filter((l) => !isBase(l)).map((l) => [l.slot, l.meal.id, l.line, l.foodId, l.q]);
}

/**
 * Calcule et enregistre la retouche du jour `index` (`day.tweaks`, clé absente s'il n'y en a pas). Ne fait rien quand la retouche est
 * désactivée. Appelée APRÈS le tirage : elle ne le modifie jamais. `budget` : celui du jour (`planBudgets`), null sans profil.
 */
export function tuneDayInPlan(ctx, plan, index, budget, bias = null) {
  if (!tuneOpts(ctx.config)) return;
  const day = plan.days[index];
  if (!day) return;
  const idx = mealIndex(ctx);
  const tweaks = tuneDay(ctx, day, day.meals.map(([slot, id]) => ({ slot, meal: idx.get(id) ?? null })), budget, bias);
  if (tweaks.length) day.tweaks = tweaks; else delete day.tweaks;
}

/** Supprime les retouches du repas (`slot`, `mealId`) d'un jour, sauf si ce couple figure encore dans ses repas ou ses repas retirés. */
export function dropTweaksOf(day, slot, mealId) {
  if (!day.tweaks) return;
  const still = (list) => (list ?? []).some(([s, id]) => s === slot && id === mealId);
  if (still(day.meals) || still(day.removed)) return;
  const kept = day.tweaks.filter(([s, id]) => !(s === slot && id === mealId));
  if (kept.length) day.tweaks = kept; else delete day.tweaks;
}
