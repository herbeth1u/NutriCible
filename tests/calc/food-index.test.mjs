import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../src/calc.js';
import { near, world } from '../helpers.mjs';

test('aliment composé : valeurs calculées depuis la recette (pain T150, confiture)', async () => {
  const w = await world();
  const pain = w.foodIdx.get('pain-complet-maison');
  assert.equal(pain.composed, true);
  const farine = w.internalIdx.get('i-farine-t150').per100;
  const levure = w.internalIdx.get('i-levure-seche').per100;
  const miel = w.foodIdx.get('miel').per100;
  near(assert, pain.per100.kcal, 0.65 * farine.kcal + 0.0075 * levure.kcal + 0.003 * miel.kcal, 1e-9);
  // deux confitures distinctes : chacune calculée depuis son propre fruit (aliment explicite, plus d'ingrédient interne)
  assert.equal(w.internalIdx.has('i-quetsche-mirabelle'), false);
  for (const [id, fruit] of [['confiture-maison', 'quetsches'], ['confiture-maison-mirabelles', 'mirabelles']]) {
    const conf = w.foodIdx.get(id);
    assert.equal(conf.composed, true);
    near(assert, conf.per100.carbs, 30 + 0.7 * w.foodIdx.get(fruit).per100.carbs, 1e-9);
    near(assert, conf.per100.kcal, 0.3 * w.internalIdx.get('i-sucre-blanc').per100.kcal + 0.7 * w.foodIdx.get(fruit).per100.kcal, 1e-9);
  }
});

test('aliment composé : une modification crée une surcharge réinitialisable', async () => {
  const w = await world();
  const calc = w.foodIdx.get('pain-complet-maison').per100;
  const over = await world({ edits: { 'pain-complet-maison': { per100: { kcal: 250, protein: 9, carbs: 45, fat: 2, fiber: 6 } } } });
  const f = over.foodIdx.get('pain-complet-maison');
  assert.equal(f.modified, true);
  assert.equal(f.per100.kcal, 250);
  assert.equal(f.calcPer100.kcal, calc.kcal);
  const reset = await world({ edits: {} });
  assert.equal(reset.foodIdx.get('pain-complet-maison').per100.kcal, calc.kcal);
});

test('ingrédients internes : absents de l\'index des aliments visibles', async () => {
  const w = await world();
  for (const id of w.foodIdx.keys()) assert.ok(!id.startsWith('i-'), id);
  const cheesecake = w.mealIdx.get('pla-cheesecake-allege');
  assert.ok(cheesecake.lines.some((l) => l.kind === 'internal'));
  assert.ok(!cheesecake.mainFoods.some((n) => /biscoff/i.test(n)), 'les ingrédients internes ne sont pas des aliments principaux');
});

test('modifier un aliment met à jour repas, densité et tags sans stockage de total', async () => {
  const before = await world();
  const after = await world({ edits: { banane: { per100: { kcal: 940, protein: 10, carbs: 205, fat: 2, fiber: 21 } } } });
  const id = 'pdj-bol-muesli-chocolat-banane';
  assert.ok(after.mealIdx.get(id).totals.kcal > before.mealIdx.get(id).totals.kcal + 800);
  assert.notEqual(after.mealIdx.get(id).density.id, before.mealIdx.get(id).density.id);
  assert.ok(after.mealIdx.get(id).tags.includes('Riche en fibres'));
  assert.equal(before.meals.length, after.meals.length);
});

test('suppression : repas incomplet, puis remplacement par un autre aliment', async () => {
  const gone = await world({ deleted: ['banane'] });
  const m = gone.mealIdx.get('col-banane-beurre-cacahuetes');
  assert.equal(m.incomplete, true);
  assert.equal(m.lines.find((l) => l.missing).missingId, 'banane');
  const repl = await world({ deleted: ['banane'], repl: { 'col-banane-beurre-cacahuetes': { banane: 'kiwi' } } });
  const r = repl.mealIdx.get('col-banane-beurre-cacahuetes');
  assert.equal(r.incomplete, false);
  assert.ok(r.lines.some((l) => l.id === 'kiwi' && l.qty === 120), 'même quantité');
});

test('avertissement kcal/macros : non bloquant, désactivable', async () => {
  const w = await world();
  assert.ok(C.kcalWarning({ kcal: 100, protein: 1, carbs: 6, fat: 0, fiber: 3 }, w.config, {}), 'étiquette incohérente signalée');
  assert.equal(C.kcalWarning(w.foodIdx.get('fruits-rouges-surgeles').per100, w.config, w.foodIdx.get('fruits-rouges-surgeles')), null, 'fruits rouges surgelés : kcal cohérentes avec les macros');
  assert.equal(C.kcalWarning(w.foodIdx.get('electrolytes').per100, w.config, w.foodIdx.get('electrolytes')), null);
  assert.equal(C.kcalWarning(w.foodIdx.get('banane').per100, w.config, w.foodIdx.get('banane')), null);
  assert.equal(C.kcalWarning({ kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }, w.config), null);
});
