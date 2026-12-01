// tests/data/validation.test.mjs : règles de validate-data sur les données du projet : valides, et doublons, références cassées, totaux stockés, champs inconnus.
// Déplacé de tests/data.test.mjs (lot 6) ; lot 2 : un champ supprimé des repas (REMOVED_MEAL_KEYS) est refusé.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateData } from '../../scripts/validate-data.mjs';
import { REMOVED_MEAL_KEYS } from '../../scripts/validate/values.js';
import { world } from '../helpers.mjs';

const clone = (x) => structuredClone(x);

test('validation : les données du projet sont valides', async () => {
  const w = await world();
  const { errors } = validateData({ foods: w.foods, internal: w.internal ? { schemaVersion: 1, ingredients: w.internal } : w.internal, meals: w.meals && { schemaVersion: 1, meals: w.meals.map((m) => m.def) }, days: w.days, config: w.config });
  assert.deepEqual(errors, []);
});

test('validation : détecte doublons, références cassées, totaux stockés et champs inconnus', async () => {
  const w = await world();
  const base = () => ({ foods: clone(w.foods), internal: { schemaVersion: 1, ingredients: clone(w.internal) }, meals: { schemaVersion: 1, meals: w.meals.map((m) => clone(m.def)) }, days: clone(w.days), config: clone(w.config) });
  const has = (d, re) => validateData(d).errors.some((e) => re.test(e));

  let d = base(); d.foods.foods[1].id = d.foods.foods[0].id; d.foods.foods[1].name = d.foods.foods[0].name;
  assert.ok(has(d, /en double/));
  d = base(); d.meals.meals[0].items.push(['aliment-fantome', 10]);
  assert.ok(has(d, /aliment-fantome/));
  d = base(); d.meals.meals[0].kcal = 500;
  assert.ok(has(d, /total stocké interdit/));
  d = base(); d.meals.meals[0].category = 'Brunch';
  assert.ok(has(d, /catégorie/));
  for (const key of REMOVED_MEAL_KEYS) {
    d = base(); d.meals.meals[0][key] = ['Jour de fête'];
    assert.ok(has(d, new RegExp(`champ « ${key} » supprimé`)), `champ supprimé « ${key} » refusé`);
  }
  d = base(); d.days.week.pop();
  assert.ok(has(d, /semaine type doit contenir 7 jours/), 'semaine de moins de 7 jours');
  d = base(); d.days.week[0].active = -5;
  assert.ok(has(d, /« active » doit être un entier/), 'calories actives négatives');
  d = base(); d.days.week[0].active = 375.5;
  assert.ok(has(d, /« active » doit être un entier/), 'calories actives non entières');
  d = base(); d.days.week[1].cheat = 'oui';
  assert.ok(has(d, /« cheat » doit être un booléen/), 'cheat non booléen');
  d = base(); d.days.days = [];
  assert.ok(has(d, /« days » \(journées types de repas\) n'existe plus/), 'ancien bloc days refusé');
  d = base(); d.foods.foods[0].season = 'printemps';
  assert.ok(has(d, /saison/));
  d = base(); d.foods.foods[0].name = 'Œufs, durs';
  assert.ok(has(d, /virgule/));
  d = base(); d.meals.meals[0].internal = [['i-inconnu', 5]];
  assert.ok(has(d, /i-inconnu/));
  d = base(); d.foods.foods[0].per100.kcal = -3;
  assert.ok(has(d, /per100\.kcal/));
  d = base(); d.config.density['Dîner'] = { lightMax: 800, moderateMax: 500 };
  assert.ok(has(d, /densité/));
});
