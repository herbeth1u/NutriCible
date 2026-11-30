// tests/data/balance-config.test.mjs : validation des blocs cheat, balance, activity et calc.fatPerKg de config.json (lot 1, équilibrage).
// Une config valide (celle du dépôt), puis une erreur déclenchée par règle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateData } from '../../scripts/validate-data.mjs';
import { world } from '../helpers.mjs';

const clone = (x) => structuredClone(x);

test('config du budget de la semaine : valeurs du dépôt valides, une erreur par règle', async () => {
  const w = await world();
  const base = () => ({ foods: clone(w.foods), internal: { schemaVersion: 1, ingredients: clone(w.internal) }, meals: { schemaVersion: 1, meals: w.meals.map((m) => clone(m.def)) }, days: clone(w.days), config: clone(w.config) });
  const errorsOf = (mut) => { const d = base(); mut(d.config); return validateData(d).errors.filter((e) => /^config : (cheat|balance|activity|calc\.fatPerKg)|^config : bloc « (cheat|balance|activity|calc\.fatPerKg)/.test(e)); };
  const bad = (mut, re) => assert.ok(errorsOf(mut).some((e) => re.test(e)), `${re} : ${JSON.stringify(errorsOf(mut))}`);

  assert.deepEqual(errorsOf(() => {}), [], 'config du dépôt');
  assert.deepEqual(w.config.cheat, { kcal: 3000, completeFrom: 100 });
  assert.deepEqual(w.config.balance, { cutCap: 0.2, eveBonus: { rate: 0.1, fromActive: 1000, maxKcal: 250 } });
  assert.deepEqual(w.config.activity, { shortcuts: [0, 375, 1125, 1500], max: 6000, step: 10 });
  assert.deepEqual(w.config.calc.fatPerKg, { rest: 1.1, active: 1.0, fullAt: 750 });

  // blocs absents
  for (const [key, mut] of [['cheat', (c) => delete c.cheat], ['balance', (c) => delete c.balance], ['balance.eveBonus', (c) => delete c.balance.eveBonus], ['activity', (c) => delete c.activity], ['calc.fatPerKg', (c) => delete c.calc.fatPerKg]]) bad(mut, new RegExp(`bloc « ${key.replace('.', '\\.')} » manquant`));

  // nombres finis
  bad((c) => { c.cheat.kcal = '3000'; }, /cheat\.kcal doit être un nombre fini/);
  bad((c) => { c.cheat.completeFrom = null; }, /cheat\.completeFrom doit être un nombre fini/);
  bad((c) => { c.balance.cutCap = NaN; }, /balance\.cutCap doit être un nombre fini/);
  bad((c) => { c.balance.eveBonus.rate = Infinity; }, /rate doit être un nombre fini/);
  bad((c) => { delete c.balance.eveBonus.fromActive; }, /fromActive doit être un nombre fini/);
  bad((c) => { c.balance.eveBonus.maxKcal = 'x'; }, /maxKcal doit être un nombre fini/);
  bad((c) => { c.activity.max = undefined; }, /activity\.max doit être un nombre fini/);
  bad((c) => { c.activity.step = '10'; }, /activity\.step doit être un nombre fini/);
  bad((c) => { c.calc.fatPerKg.rest = null; }, /fatPerKg\.rest doit être un nombre fini/);
  bad((c) => { c.calc.fatPerKg.active = NaN; }, /fatPerKg\.active doit être un nombre fini/);
  bad((c) => { c.calc.fatPerKg.fullAt = 'x'; }, /fatPerKg\.fullAt doit être un nombre fini/);

  // bornes
  bad((c) => { c.cheat.kcal = 0; }, /cheat\.kcal doit être > 0/);
  bad((c) => { c.cheat.kcal = -3000; }, /cheat\.kcal doit être > 0/);
  bad((c) => { c.cheat.completeFrom = -1; }, /completeFrom doit être ≥ 0/);
  bad((c) => { c.balance.cutCap = -0.1; }, /cutCap doit être compris entre 0 et 1/);
  bad((c) => { c.balance.cutCap = 1.5; }, /cutCap doit être compris entre 0 et 1/);
  bad((c) => { c.balance.eveBonus.rate = -0.1; }, /rate doit être compris entre 0 et 1/);
  bad((c) => { c.balance.eveBonus.rate = 1.1; }, /rate doit être compris entre 0 et 1/);
  bad((c) => { c.balance.eveBonus.fromActive = 0; }, /fromActive doit être > 0/);
  bad((c) => { c.balance.eveBonus.maxKcal = 0; }, /maxKcal doit être > 0/);
  bad((c) => { c.calc.fatPerKg.fullAt = 0; }, /fullAt doit être > 0/);

  // limites admises : 0 et 1 pour cutCap et rate, completeFrom = 0
  assert.deepEqual(errorsOf((c) => { c.balance.cutCap = 0; c.balance.eveBonus.rate = 1; c.cheat.completeFrom = 0; }), []);
  assert.deepEqual(errorsOf((c) => { c.balance.cutCap = 1; c.balance.eveBonus.rate = 0; }), []);

  // raccourcis : 4 entiers de 0 à max
  bad((c) => { c.activity.shortcuts = [0, 375, 1125]; }, /shortcuts doit contenir 4 valeurs/);
  bad((c) => { c.activity.shortcuts = [0, 375, 1125, 1500, 2000]; }, /shortcuts doit contenir 4 valeurs/);
  bad((c) => { delete c.activity.shortcuts; }, /shortcuts doit contenir 4 valeurs/);
  bad((c) => { c.activity.shortcuts = [0, 375.5, 1125, 1500]; }, /4 entiers de 0 à 6000/);
  bad((c) => { c.activity.shortcuts = [-1, 375, 1125, 1500]; }, /4 entiers de 0 à 6000/);
  bad((c) => { c.activity.shortcuts = [0, 375, 1125, 6001]; }, /4 entiers de 0 à 6000/);
  bad((c) => { c.activity.shortcuts = [0, '375', 1125, 1500]; }, /4 entiers de 0 à 6000/);
  assert.deepEqual(errorsOf((c) => { c.activity.shortcuts = [0, 6000, 6000, 0]; }), [], 'bornes incluses, ordre libre');
});
