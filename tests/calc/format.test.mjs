import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../src/calc.js';
import { near, world } from '../helpers.mjs';

const flat = (s) => s.replace(/\s/g, ' '); // espaces insécables → espace

test('macros : scale, add, sum', () => {
  const a = { kcal: 100, protein: 10, carbs: 20, fat: 5, fiber: 2 };
  assert.deepEqual(C.scale(a, 2), { kcal: 200, protein: 20, carbs: 40, fat: 10, fiber: 4 });
  assert.deepEqual(C.add(a, a), C.scale(a, 2));
  assert.deepEqual(C.sum([a, a, a]), C.scale(a, 3));
  assert.deepEqual(C.sum([]), C.zero());
});

test("arrondis : kcal et macros à l'unité, quantités", () => {
  assert.equal(C.fmtInt(487.9), '488');
  assert.equal(C.fmtInt(487.4), '487');
  assert.equal(C.fmtInt(-0.4), '0');
  assert.equal(flat(C.fmtInt(1234.5)), '1 235');
  assert.equal(C.fmtKcal(487.9), C.fmtInt(487.9));
  assert.equal(C.fmtG(12.5), '13');
  assert.ok(Object.is(C.roundDisplay(-0.4), 0), 'jamais −0');
  assert.equal(C.roundDisplay(504.2), 504);
  assert.equal(C.fmtSigned(12.4), '+12');
  assert.equal(C.fmtSigned(-12.4), '-12');
  assert.equal(C.fmtSigned(0.3), '0');
  assert.equal(C.fmtSigned(-0.3), '0');
  assert.equal(flat(C.fmtSigned(1234.5)), '+1 235');
  assert.equal(C.roundKcal, undefined);
  assert.equal(C.roundG, undefined);
  assert.equal(C.fmtQty(0.4), '0,4');
  assert.equal(C.fmtQty(23.7), '24');
  assert.equal(C.fmtQty(120), '120');
});

test("calculs : jamais d'arrondi intermédiaire", async () => {
  const w = await world();
  const m = w.mealIdx.get('col-banane-beurre-cacahuetes');
  const expected = (120 * 94 + 15 * 610) / 100;
  near(assert, m.totals.kcal, expected);
});

test('textes à copier : repas et journée', async () => {
  const w = await world();
  const txt = C.mealToText(w.mealIdx.get('din-poulet-courgette-champignons'));
  assert.match(txt, /^Poulet poêlé courgette champignons et riz complet \(Dîner\) : \d+ kcal/);
  assert.match(txt, /- 180 g Filet de poulet entier \(cru\)/);
  assert.match(txt, /Préparation :/);
  assert.match(txt, /\* valeur estimée/);
  const m = w.mealIdx.get('col-dattes-amandes');
  const day = C.dayToText('Calories actives : 0 kcal', [{ meal: m, factor: 1.25 }], m.totals, null);
  assert.match(day, /×1,25/);
});
