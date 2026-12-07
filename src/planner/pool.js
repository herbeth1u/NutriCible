// src/planner/pool.js — candidats d'un créneau et état de la semaine déjà tirée (repas pris, budget de répétitions).
// Entrées : le contexte `ctx`, un jour { active, cheat }, un créneau, un planning et le jour à exclure.
// Sorties : poolFor, stateOf, emptyState, baseFilter, canLegume (internes au dossier).

import { roundDisplay } from '../calc.js';
import { mealInSeason } from '../season.js';
import { SLOT, activeOf, foodIdsOf, isBatch, isLegume, isLongDay, isOffal, isSalmon, mealIndex, monthOf, slotsFor } from './rules.js';
import { varietyBudget } from './variety.js';

/** Les `n` repas de `list` dont la valeur `of(repas)` est la plus proche de `goal` (départage : identifiant, pour un résultat déterministe). */
const nearest = (list, of, goal, n) => [...list].sort((x, y) => Math.abs(of(x) - goal) - Math.abs(of(y) - goal) || (x.id < y.id ? -1 : 1)).slice(0, n);

/**
 * Filtres numériques d'un créneau (niveau de relâchement `numeric`), d'après les calories actives `a` du jour : petit-déjeuner d'un jour long
 * « OK avant effort » ; déjeuner et dîner d'un jour long d'au moins `bigMealMinKcal` ; « Pendant l'effort » : les `candidates` repas aux kcal les
 * plus proches de `share × a` ; « Récupération » : autant de repas (`effort.candidates`) aux glucides les plus proches de `carbShare × a / 4` g.
 * Les seuils portent sur la valeur affichée (`roundDisplay`).
 */
function byThresholds(ctx, day, slot, list) {
  const { activity, activity: { effort, recovery } } = ctx.config.planner;
  const a = activeOf(day);
  const long = isLongDay(ctx, day);
  if (slot === SLOT.breakfast) return long ? list.filter((m) => m.autoTags.includes(ctx.config.autoTags.okBeforeEffort.label)) : list;
  if (slot === SLOT.lunch || slot === SLOT.dinner) return long ? list.filter((m) => roundDisplay(m.totals.kcal) >= activity.bigMealMinKcal) : list;
  if (slot === SLOT.effort) return nearest(list, (m) => m.totals.kcal, effort.share * a, effort.candidates);
  if (slot === SLOT.recovery) return nearest(list, (m) => m.totals.carbs, (recovery.carbShare * a) / 4, effort.candidates);
  return list;
}

/**
 * Candidats d'un créneau : repas complets de la catégorie, filtrés par les règles dures, puis, au niveau `numeric`, par les seuils sur les
 * calories actives du jour (`byThresholds`), puis par l'exigence `pred` éventuelle (un repas à légumineuses parmi les repas déjà retenus : jamais les
 * plus proches d'abord). `f` : { counts, taken, repeatsLeft, offalLeft, salmonLeft, repeat, numeric, allowBatch }.
 * Un repas est écarté s'il est déjà pris ce jour-là (`taken`), s'il a atteint `variety.maxPerMeal` dans la semaine (`counts`, les
 * autres jours) ou s'il serait une nouvelle répétition alors que le budget est consommé (`repeatsLeft`). Un jour fixe (cheat meal)
 * ne répète pas : ses blocs ne comptent pas dans le budget de variété. Niveau `repeat` : dernier recours, tous ces plafonds sautent
 * (les répétitions restent réparties : on garde les repas les moins utilisés). Un plat en plusieurs fois (`isBatch`) n'est jamais candidat d'un tirage
 * ordinaire : seul `planBatches` le pose, avec `allowBatch: true` (jamais un nombre de parts autre que `batchParts`). Quand il l'est, ses parts ne sont ni
 * plafonnées par `maxPerMeal` ni des répétitions : seul « déjà pris ce jour-là » les écarte.
 */
export function poolFor(ctx, day, slot, f, pred = null) {
  const { config } = ctx;
  const month = monthOf(ctx);
  const fixed = day.cheat === true; // créneau « Repas plaisir » : les blocs cheat meal seulement
  const cap = fixed ? 1 : config.planner.variety.maxPerMeal;
  const open = (m) => {
    if (f.taken.has(m.id)) return false;
    if (isBatch(m)) return true;
    const n = f.counts.get(m.id) ?? 0;
    return n < cap && (fixed || n === 0 || f.repeatsLeft > 0);
  };
  const base = ctx.meals.filter((m) => !m.incomplete && m.category === slot && !!m.cheat === fixed
    && (f.offalLeft > 0 || !isOffal(m, config)) && (f.salmonLeft > 0 || !isSalmon(m, config)) && mealInSeason(m, month) && (f.allowBatch === true || !isBatch(m)));
  // Les seuils se calculent sur tous les repas du créneau, avant les plafonds de répétition : les « plus proches » d'un jour restent les mêmes
  // toute la semaine, et quand ils sont pris le créneau reste vide (omis s'il est optionnel) au lieu de glisser vers des repas plus éloignés.
  const narrowed = f.numeric && !fixed ? byThresholds(ctx, day, slot, base) : base;
  const required = (list) => (pred ? list.filter(pred) : list);
  const out = required(narrowed.filter(open));
  if (out.length || !f.repeat) return out;
  // Dernier recours : les plafonds sautent, mais on répartit les répétitions (le repas le moins utilisé d'abord, jour même compris).
  const all = required(narrowed);
  const used = (m) => (f.counts.get(m.id) ?? 0) + (f.taken.has(m.id) ? 1 : 0);
  const least = Math.min(...all.map(used));
  return all.filter((m) => used(m) === least);
}

/**
 * Ce qui est déjà pris dans la semaine hors le jour `except` : occurrences de chaque repas (`counts`, `used` = repas présents),
 * aliments à acheter (`foods`, jours ordinaires), répétitions déjà consommées et reste du budget (`repeats`, `repeatsLeft`),
 * abats, saumon, repas à légumineuses (par occurrence). Les parts d'un plat en plusieurs fois n'entrent ni dans `counts` ni dans
 * les répétitions : elles sont comptées à part dans `batch` ({ idRepas: nombre de parts présentes }) ; `used`, les aliments et les
 * compteurs d'abats, de saumon et de légumineuses les comptent comme tout repas (un plat au saumon en 3 parts = 3 repas au saumon).
 */
export function stateOf(ctx, plan, except) {
  const { config } = ctx;
  const idx = mealIndex(ctx);
  const counts = new Map();
  const regular = new Map(); // occurrences sur les jours ordinaires : base du budget de répétitions
  const batch = {}; // parts de chaque plat en plusieurs fois
  const foods = new Set();
  let offal = 0;
  let salmon = 0;
  let legume = 0;
  plan.days.forEach((d, i) => {
    if (i === except) return;
    for (const [, id] of d.meals) {
      const m = idx.get(id);
      const part = isBatch(m);
      if (part) batch[id] = (batch[id] ?? 0) + 1;
      else counts.set(id, (counts.get(id) ?? 0) + 1);
      const block = !!m?.cheat; // un bloc cheat meal ne compte ni dans le budget de répétitions ni dans les achats ; les repas qui complètent un jour de cheat, si
      if (!block && !part) regular.set(id, (regular.get(id) ?? 0) + 1);
      if (!m) continue;
      if (!block) for (const f of foodIdsOf(m)) foods.add(f);
      if (isOffal(m, config)) offal += 1;
      if (isSalmon(m, config)) salmon += 1;
      if (isLegume(m, config)) legume += 1;
    }
  });
  let repeats = 0;
  for (const n of regular.values()) repeats += n - 1;
  const budget = varietyBudget(ctx, plan.days);
  return { used: new Set([...counts.keys(), ...Object.keys(batch)]), counts, foods, repeats, repeatsLeft: Math.max(0, budget - repeats), offal, salmon, legume, batch };
}

/** Semaine vide : rien de pris, tout le budget de répétitions disponible. */
export const emptyState = (ctx, plan) => ({ used: new Set(), counts: new Map(), foods: new Set(), repeats: 0, repeatsLeft: varietyBudget(ctx, plan.days), offal: 0, salmon: 0, legume: 0, batch: {} });

/** Filtre strict de départ d'une semaine déjà tirée `state`. Un plat en plusieurs fois en est refusé, sauf `allowBatch: true` (réservé à `planBatches`). */
export const baseFilter = (ctx, state, { allowBatch = false } = {}) => {
  const { maxOffalPerWeek, maxSalmonMeals } = ctx.config.planner.rules;
  return { counts: state.counts, taken: new Set(), repeatsLeft: state.repeatsLeft, offalLeft: Math.max(0, maxOffalPerWeek - state.offal), salmonLeft: Math.max(0, maxSalmonMeals - state.salmon), repeat: false, numeric: true, allowBatch };
};

/** Un jour peut-il accueillir un repas à légumineuses (filtres numériques stricts, repas encore libres) ? */
export function canLegume(ctx, day, state) {
  return slotsFor(ctx, day).some((s) => poolFor(ctx, day, s, baseFilter(ctx, state), (m) => isLegume(m, ctx.config)).length > 0);
}
