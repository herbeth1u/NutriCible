// tests/ai/perso.mjs : repas perso fictifs et réponses analysées pour les tests de src/ai/patch.js (lot D) ; ce fichier n'est pas un test.
import { aiConfig, STATUS } from '../../src/ai/format.js';
import { planPatches, sigOf } from '../../src/ai/patch.js';
import { resolveMeal } from '../../src/calc.js';
import { world } from '../helpers.mjs';

export const W = await world();
export const cfg = aiConfig(W.config);
export const ctxOf = (baseNames = []) => ({ baseNames });
export const baseNames = W.meals.map((m) => m.name);
export const OFFAL = W.config.planner.rules.offalTag;
export const KEYS = ['id', 'name', 'category', 'tags', 'time', 'notes', 'prep', 'variant', 'items', 'internal'];

/** `n` repas perso à partir des premiers repas du recueil (ingrédients réels), avec un nom, une préparation, une note et des tags propres. */
export const persoMeals = (n, tagsOf = () => []) => W.meals.filter((m) => m.lines.some((l) => l.kind === 'food')).slice(0, n).map((m, i) => ({
  id: `perso-${i}`, name: `Perso ${i} ${m.name}`, category: m.category, tags: tagsOf(i), time: m.time ?? null, notes: `Note ${i}`, prep: `Préparation ${i}.`, variant: '',
  items: m.def.items.map(([id, q]) => [id, q]), internal: (m.def.internal ?? []).map(([id, q]) => [id, q]),
}));
export const itemsOf = (meals) => meals.map((m, i) => ({ id: `v${i + 1}`, ref: m.id, mandatory: false, category: m.category, lines: [{ name: 'A', qty: 100, unit: 'g' }], name: m.name, prep: m.prep, notes: m.notes, tags: m.tags }));
export const sigsOf = (meals) => new Map(meals.map((m) => [m.id, sigOf(m)]));
export const plan = (items, replies) => planPatches(items, new Map(replies), cfg).map((p) => ({ ...p, ref: items.find((it) => it.id === p.id).ref }));
export const better = (nom, extra = {}) => ({ statut: STATUS.IMPROVE, nom, ...extra });
export const totals = (def) => resolveMeal(def, W.ctx).totals;
export const frozen = (x) => JSON.parse(JSON.stringify(x));
