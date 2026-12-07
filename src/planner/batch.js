// src/planner/batch.js — paquets de plats à manger en plusieurs fois : quel plat, quels jours, et les parts déjà présentes d'un jour.
// Entrées : `ctx` (config, repas), le planning en cours (jours { active, cheat } dont les blocs de cheat meal sont déjà tirés) et un générateur `rng()`.
// Sorties : planBatches, partsOf, dayComplete, packDay (internes au dossier). Règle : `docs/planificateur/variete.md`, plats en plusieurs fois.

import { mealWeight } from './draw.js';
import { baseFilter, poolFor, stateOf } from './pool.js';
import { pickWeighted, sample } from './rng.js';
import { batchPartsOf, foodIdsOf, isBatch, isOffal, isSalmon, mealIndex, optionalSlots, slotsFor, withPlanMonth } from './rules.js';

/** Un jour peut recevoir une part au tirage : calories actives positives et pas de cheat meal. */
export const packDay = (day) => day.cheat !== true; // jour ordinaire ; les calories actives n'agissent que par les créneaux qu'elles ouvrent (`slotsFor`)

/**
 * Les parts d'un jour à garder quand on le tire de nouveau ou qu'on change ses calories : { créneau: identifiant } des repas du jour qui sont des plats en plusieurs
 * fois, sur un créneau que le jour a encore. Un jour de cheat meal n'en garde aucune (son seul créneau est le bloc).
 */
export function partsOf(ctx, day) {
  const out = {};
  if (day.cheat === true) return out;
  const idx = mealIndex(ctx);
  const slots = slotsFor(ctx, day);
  for (const [slot, id] of day.meals) if (slots.includes(slot) && isBatch(idx.get(id))) out[slot] = id;
  return out;
}

/** Le jour a-t-il tous ses créneaux obligatoires ? Faux quand le dernier niveau du tirage a laissé un créneau vide. */
export function dayComplete(ctx, day) {
  const optional = optionalSlots(ctx, day);
  return slotsFor(ctx, day).every((slot) => optional.includes(slot) || day.meals.some(([s]) => s === slot));
}

/**
 * Paquets de la semaine : jusqu'à `planner.batch.maxPerWeek` tentatives, chacune réussie avec la probabilité `weekChance`. Un paquet est un plat en plusieurs fois
 * (au plus une fois par semaine) posé sur exactement `batchParts` jours, au créneau de sa catégorie. Jours possibles : ni cheat meal, ni sans calories actives, ni
 * déjà occupés par un paquet ; le plat y est admis quand `poolFor` le contient (saison et seuils numériques compris). Un plat au saumon ou aux abats dont les
 * parts feraient dépasser le plafond de la semaine est refusé en entier. Le plat est tiré avec `mealWeight` ; ses jours sont tirés au hasard parmi ceux qui
 * l'admettent. Aucun candidat : aucun paquet, sans erreur.
 * @returns {Object<number, Object<string, string>>} `pinned` : { indice du jour: { créneau: identifiant du repas } }
 */
export function planBatches(ctx, plan, rng) {
  const { config } = ctx;
  const cfg = config.planner.batch;
  const pinned = {};
  const meals = ctx.meals.filter((m) => isBatch(m) && !m.incomplete && !m.cheat);
  if (!cfg || !(cfg.maxPerWeek > 0) || !meals.length) return pinned;
  const pctx = withPlanMonth(ctx, plan);
  const state = stateOf(pctx, plan, -1);
  const { maxOffalPerWeek, maxSalmonMeals } = config.planner.rules;
  let { salmon, offal } = state;
  const foods = new Set(state.foods);
  const weight = mealWeight(config, state, foods);
  const filter = baseFilter(pctx, state, { allowBatch: true });
  const pools = new Map(); // « jour|créneau » → identifiants admis (le filtre ne change pas d'un paquet à l'autre)
  const admits = (i, slot, id) => {
    const key = `${i}|${slot}`;
    if (!pools.has(key)) pools.set(key, new Set(poolFor(pctx, plan.days[i], slot, filter).map((m) => m.id)));
    return pools.get(key).has(id);
  };
  const chosen = new Set();
  for (let k = 0; k < cfg.maxPerWeek; k += 1) {
    if (!(rng() < cfg.weekChance)) continue;
    const free = plan.days.map((_, i) => i).filter((i) => packDay(plan.days[i]) && !pinned[i]);
    const options = [];
    for (const meal of meals) {
      const n = batchPartsOf(meal);
      if (chosen.has(meal.id)) continue;
      if (isSalmon(meal, config) && salmon + n > maxSalmonMeals) continue;
      if (isOffal(meal, config) && offal + n > maxOffalPerWeek) continue;
      const days = free.filter((i) => slotsFor(pctx, plan.days[i]).includes(meal.category) && admits(i, meal.category, meal.id));
      if (days.length >= n) options.push([meal, days]);
    }
    if (!options.length) continue;
    const [meal, days] = pickWeighted(rng, options, ([m]) => weight(m));
    const n = batchPartsOf(meal);
    for (const i of sample(rng, days, n)) pinned[i] = { [meal.category]: meal.id };
    chosen.add(meal.id);
    if (isSalmon(meal, config)) salmon += n;
    if (isOffal(meal, config)) offal += n;
    for (const id of foodIdsOf(meal)) foods.add(id);
  }
  return pinned;
}
