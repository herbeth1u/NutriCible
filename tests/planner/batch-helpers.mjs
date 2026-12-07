// tests/planner/batch-helpers.mjs — outils communs des tests des plats en plusieurs fois (batch-*.test.mjs) : repas fictifs (clones de dîners du recueil avec `batchParts`), contexte, comptage des parts.
// Repas fictifs uniquement : les vrais plats en plusieurs fois du recueil (quiches) sont retirés du contexte de ces tests.
import * as P from '../../src/planner.js';
import { resolveMeal } from '../../src/calc.js';
import { FICTIVE, plannerCtx, uniformDays, world } from '../helpers.mjs';

export const clone = (x) => structuredClone(x);
export const SLOT = 'Dîner';
export const SMALL = 'din-poulet-courgette-champignons'; // 671 kcal : refusé les jours longs (bigMealMinKcal)
export const SALMON = 'din-saumon-poireau-pommes-de-terre';
export const KCAL = [400, 700, 1000, 1400]; // calories actives des quatre profils fictifs
export const week = (active) => uniformDays({ active, cheat: false });
export const codes = (view) => view.warnings.map((x) => x.code);

/** Repas fictif tiré d'un repas du recueil, avec les champs de `extra`. */
export const fictive = (w, id, extra, from) => resolveMeal({ ...clone(w.mealIdx.get(from).def), id, name: `Plat fictif ${id}`, ...extra, origin: 'recueil' }, w.ctx);
/** Dîners ordinaires du recueil, du plus copieux au plus léger. */
export const dinnersOf = (w) => w.meals.filter((m) => m.category === SLOT && !m.cheat && !m.batchParts && !P.isSalmon(m, w.config) && !P.isOffal(m, w.config)).sort((a, b) => b.totals.kcal - a.totals.kcal);
/** Configuration du planificateur modifiée par `patch(planner)`. */
export const withPlanner = (w, patch) => ({ ...w, config: { ...w.config, planner: { ...w.config.planner, ...patch(w.config.planner) } } });
export const withBatch = (w, batch) => withPlanner(w, (p) => ({ batch: { ...p.batch, ...batch } }));

/** Contexte (profil fictif) du recueil et de repas fictifs `extra` : [id, batchParts, repas d'origine]. */
export async function setup({ batch = {}, extra = [], keep = () => true, planner = (p) => p } = {}) {
  const w = withPlanner(withBatch(await world(), batch), planner);
  const big = dinnersOf(w);
  const fics = extra.map(([id, parts, from], k) => fictive(w, id, parts ? { batchParts: parts } : {}, from ?? big[k].id));
  const ctx = plannerCtx(w, FICTIVE, { meals: [...w.meals.filter((m) => !m.batchParts && keep(m)), ...fics] });
  return { w, ctx, fics };
}
/** Parts d'un planning : { identifiant du plat en plusieurs fois: [{ day, slot }] }, jours de cheat meal compris. */
export function partsIn(ctx, plan) {
  const out = {};
  plan.days.forEach((d, day) => { for (const [slot, id] of d.meals) if (ctx.mealIdx.get(id)?.batchParts > 0) (out[id] ??= []).push({ day, slot }); });
  return out;
}
export const countOf = (plan, id) => plan.days.reduce((n, d) => n + d.meals.filter(([, m]) => m === id).length, 0);
