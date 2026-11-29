import test from 'node:test';
import assert from 'node:assert/strict';
import { validateData } from '../../scripts/validate-data.mjs';
import { world } from '../helpers.mjs';

test('config.planner : validée par validate-data (références, listes, nombres)', async () => {
  const w = await world();
  const ok = validateData({ foods: w.foods, internal: w.internal ? { schemaVersion: 1, ingredients: w.internal } : w.internal, meals: w.meals && { schemaVersion: 1, meals: w.meals.map((m) => m.def) }, days: w.days, config: w.config });
  assert.deepEqual(ok.errors, []);
  const bad = (mutate) => {
    const config = structuredClone(w.config);
    mutate(config.planner);
    return validateData({ foods: w.foods, internal: { schemaVersion: 1, ingredients: w.internal }, meals: { schemaVersion: 1, meals: w.meals.map((m) => m.def) }, days: w.days, config }).errors.join('\n');
  };
  assert.match(bad((p) => { p.slots.rest = ['Brunch']; }), /catégorie « Brunch » inconnue/);
  assert.match(bad((p) => { delete p.contexts.repos; }), /contextes manquants pour le type de journée « repos »/);
  assert.match(bad((p) => { p.contexts.repos = ['Jour de fête']; }), /contexte « Jour de fête » inconnu/);
  assert.match(bad((p) => { p.rules.salmonFoods = ['truite']; }), /aliment « truite » inconnu/);
  assert.match(bad((p) => { p.rules.offalTag = 'Frites'; }), /tag « Frites » inconnu/);
  assert.match(bad((p) => { p.rules.milkCocoa.outings = ['enorme']; }), /sortie « enorme » inconnue/);
  assert.match(bad((p) => { p.fixedDayTypes = ['x']; }), /type de journée « x » inconnu/);
  assert.match(bad((p) => { p.attempts = 0; }), /attempts/);
  assert.match(bad((p) => { p.floor = 1.5; }), /floor/);
  assert.match(bad((p) => { delete p.adjust; }), /adjust : bloc/);
  assert.match(bad((p) => { p.adjust.week.min = 1.5; }), /adjust\.week/);
  assert.match(bad((p) => { p.adjust.day.max = 0.9; }), /adjust\.day/);
  assert.match(bad((p) => { p.adjust.step = 0; }), /adjust\.step/);
  assert.match(bad((p) => { delete p.variety; }), /variety : bloc/);
  assert.match(bad((p) => { p.variety.maxPerMeal = 0; }), /variety\.maxPerMeal/);
  assert.match(bad((p) => { p.variety.minDistinctShare = 1.2; }), /variety\.minDistinctShare/);
  assert.match(bad((p) => { p.variety.reuseWeight = 0; }), /variety\.reuseWeight/);
  assert.match(bad((p) => { p.variety.ingredientAffinity = -1; }), /variety\.ingredientAffinity/);
  const noBlock = structuredClone(w.config);
  delete noBlock.planner;
  assert.match(validateData({ foods: w.foods, internal: { schemaVersion: 1, ingredients: w.internal }, meals: { schemaVersion: 1, meals: w.meals.map((m) => m.def) }, days: w.days, config: noBlock }).errors.join('\n'), /bloc « planner » manquant/);
});
