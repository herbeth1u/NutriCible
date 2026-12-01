// src/planner/week-macros.js — bilan hebdomadaire des macros (apports de la semaine contre la somme des cibles) et seconde passe de retouches.
// Entrées : `ctx` (config, profil), les jours lus (`readDays`), un planning et le budget de ses jours (`planBalance`).
// Sorties : weekMacros (public, lu par viewPlan et audit.js) ; balanceWeekMacros (interne au dossier, appelée par generateWeek).

import { readDays } from './read.js';
import { tuneDayInPlan, tuneOpts } from './tune.js';

/**
 * Seuils du bilan, dans l'ordre de priorité de la spécification : protéines au moins au minimum de la semaine, glucides à 90 % ou plus
 * de la cible, fibres à 95 % ou plus, lipides à 20 % des kcal ou plus. Les glucides passent avant les lipides : l'énergie du jour est fixée,
 * un gramme de lipides se paie en glucides.
 */
export const WEEK_MIN = { protein: 1, carbs: 0.9, fiber: 0.95, fat: 0.2 };
export const MACRO_ORDER = ['protein', 'carbs', 'fiber', 'fat'];
const ROUNDS = 2; // tours de seconde passe par macro en retard
const BOOST = 4; // la macro en retard pèse 4 fois plus dans le coût de la retouche de ses jours
const EPS = 1e-6;

/**
 * Bilan de la semaine : pour chaque macro `{ intake, target, ratio, min, missing, ok }` (g ; lipides : `ratio` = part des kcal) et `short`, la liste
 * des macros sous leur seuil (vide : rien à signaler). Cibles : protéines au minimum du jour ; glucides et fibres calculés sur le budget du jour
 * (cheat meal compris : un jour de cheat meal a sa demande pour budget). null sans profil complet (pas de cibles).
 */
export function weekMacros(ctx, days) {
  if (!ctx.profile || !days.length || days.some((d) => !d.target)) return null;
  const { kcalPerGram: g, fiberPer1000kcal } = ctx.config.calc;
  const s = { protein: 0, proteinMin: 0, carbs: 0, carbsTarget: 0, fiber: 0, fiberTarget: 0, fat: 0, kcal: 0 };
  for (const d of days) {
    const t = d.target;
    const kcal = d.budget ?? t.kcal;
    s.protein += d.adjusted.protein; s.proteinMin += t.protein.min;
    s.carbs += d.adjusted.carbs; s.carbsTarget += Math.max(0, (kcal - t.protein.mid * g.protein - t.fat * g.fat) / g.carbs);
    s.fiber += d.adjusted.fiber; s.fiberTarget += (fiberPer1000kcal * kcal) / 1000;
    s.fat += d.adjusted.fat; s.kcal += d.adjusted.kcal;
  }
  const share = s.kcal > 0 ? (s.fat * g.fat) / s.kcal : 0;
  const macro = (intake, target, min) => ({ intake, target, ratio: target > 0 ? intake / target : 1, min, missing: Math.max(0, min * target - intake), ok: intake >= min * target - EPS });
  const out = {
    protein: macro(s.protein, s.proteinMin, WEEK_MIN.protein),
    carbs: macro(s.carbs, s.carbsTarget, WEEK_MIN.carbs),
    fiber: macro(s.fiber, s.fiberTarget, WEEK_MIN.fiber),
    fat: { intake: s.fat, target: (WEEK_MIN.fat * s.kcal) / g.fat, ratio: share, min: WEEK_MIN.fat, missing: Math.max(0, (WEEK_MIN.fat * s.kcal) / g.fat - s.fat), ok: share >= WEEK_MIN.fat - EPS },
  };
  out.short = MACRO_ORDER.filter((k) => !out[k].ok);
  return out;
}

/** Manque de chaque macro, dans l'ordre de priorité, en part de son seuil : le vecteur le plus petit (ordre lexicographique) est le meilleur bilan. */
const shortfalls = (m) => MACRO_ORDER.map((k) => (m[k].ok ? 0 : Math.max(0, m[k].min - m[k].ratio) / m[k].min));
const better = (a, b) => { for (let i = 0; i < a.length; i += 1) if (Math.abs(a[i] - b[i]) > EPS) return a[i] < b[i]; return false; };

/**
 * Seconde passe, après la retouche des 7 jours : pour chaque macro en retard (dans l'ordre de priorité), les jours ordinaires, du plus gros budget
 * au plus petit, sont retouchés de nouveau avec une cible relevée de leur part du manque. Une retouche n'est gardée que si le bilan de la semaine
 * s'améliore dans l'ordre de priorité (jamais une macro prioritaire dégradée pour une autre). Le repas d'effort et le cheat meal ne se retouchent jamais
 * (`tune.excludeCategories`, blocs sans lignes). Un manque restant n'est pas caché : `viewPlan` l'expose (`week.macros`).
 * Modifie `plan` en place (appelée sur le planning en cours de génération).
 */
export function balanceWeekMacros(ctx, plan, balance) {
  if (!tuneOpts(ctx.config) || !balance || !ctx.profile) return;
  const budgets = balance.days.map((d) => d.budget);
  const read = () => weekMacros(ctx, readDays(ctx, plan, balance));
  let now = read();
  if (!now) return;
  const open = plan.days.map((d, i) => i).filter((i) => plan.days[i].cheat !== true).sort((a, b) => budgets[b] - budgets[a] || a - b);
  const total = open.reduce((n, i) => n + budgets[i], 0);
  for (const macro of MACRO_ORDER) {
    for (let round = 0; round < ROUNDS && !now[macro].ok; round += 1) {
      let progressed = false;
      for (const i of open) {
        const day = plan.days[i];
        const before = day.tweaks;
        tuneDayInPlan(ctx, plan, i, budgets[i], { add: { [macro]: (now[macro].missing * budgets[i]) / total }, weight: { [macro]: BOOST } });
        const next = read();
        if (next && better(shortfalls(next), shortfalls(now))) { now = next; progressed = true; } else if (before) day.tweaks = before; else delete day.tweaks;
        if (now[macro].ok) break;
      }
      if (!progressed) break;
    }
  }
}
