// tests/planner/variety-helpers.mjs : profils fictifs, graines et outils communs des tests de variété (variety*.test.mjs).
import assert from 'node:assert/strict';
import { FICTIVE, FICTIVE_F } from '../helpers.mjs';

export const PROFILES = {
  homme: FICTIVE,
  femme: FICTIVE_F,
  léger: { ...FICTIVE_F, weightKg: 52, heightCm: 160 },
  lourd: { ...FICTIVE, weightKg: 95, heightCm: 190, age: 25 },
  'dépense saisie': { sex: '', age: null, heightCm: null, weightKg: 70, weightMinKg: null, weightMaxKg: null, restingKcal: 1650 },
  'sans profil': null,
};
export const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 1);
export const ids = (plan) => plan.days.flatMap((d) => d.meals.map(([, id]) => id));
/** Variété de la semaine : plafond par repas, jamais deux fois le même jour, plancher de repas distincts (hors jours fixes). */
export function assertVariety(plan, config, where) {
  const v = config.planner.variety;
  const count = new Map();
  for (const d of plan.days) {
    assert.equal(new Set(d.meals.map(([, id]) => id)).size, d.meals.length, `${where} : un repas deux fois le ${d.label}`);
    for (const [, id] of d.meals) count.set(id, (count.get(id) ?? 0) + 1);
  }
  for (const [id, n] of count) assert.ok(n <= v.maxPerMeal, `${where} : ${id} ${n} fois`);
  const regular = plan.days.filter((d) => !d.cheat).flatMap((d) => d.meals.map(([, id]) => id));
  assert.ok(new Set(regular).size / regular.length >= v.minDistinctShare - 1e-9, `${where} : ${new Set(regular).size} repas distincts sur ${regular.length}`);
}
export const codes = (view) => view.warnings.map((x) => x.code);
/** Contexte dont le bloc `planner.variety` est surchargé. */
export const withVariety = (w, patch) => ({ ...w, config: { ...w.config, planner: { ...w.config.planner, variety: { ...w.config.planner.variety, ...patch } } } });
export const shoppingLines = (view) => view.shopping.groups.reduce((n, g) => n + g.items.length, 0);
