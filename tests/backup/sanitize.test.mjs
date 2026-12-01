import test from 'node:test';
import assert from 'node:assert/strict';
import { APP, emptyUser, parseBackup, sanitizeUser } from '../../src/backup.js';
import { food, meal, day, WEEK, plan } from './fixtures.mjs';
import { FICTIVE } from '../helpers.mjs';

test('restauration : nettoyage des types et des clés inconnues', () => {
  const dirty = {
    profile: { sex: 'X', age: '30', heightCm: 180, weightKg: -1, pirate: true },
    meals: [meal('m', 'Ok'), { id: 'x' }, null, { ...meal('m2', 'Avec items'), items: [['banane', 'beaucoup'], ['kiwi', 50], [3, 4]] }],
    foods: [food('f', 'Ok'), { id: 'z' }, { ...food('f2', 'Neg'), per100: { kcal: -5, protein: 'a' } }],
    foodEdits: { banane: { name: 'B', hack: 1, per100: { kcal: 5 } }, kiwi: 'non' },
    deletedFoods: ['a', 3, null],
    replacements: { m: { a: 'b', c: 3 }, n: 'non' },
  };
  const u = sanitizeUser(dirty);
  assert.equal(u.profile.sex, '');
  assert.equal(u.profile.age, null);
  assert.equal(u.profile.heightCm, 180);
  assert.ok(!('pirate' in u.profile));
  assert.deepEqual(u.meals.map((m) => m.id), ['m', 'm2']);
  assert.deepEqual(u.meals[1].items, [['kiwi', 50]]);
  assert.deepEqual(u.foods.map((f) => f.id), ['f', 'f2']);
  assert.deepEqual(u.foods[1].per100, { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 });
  assert.deepEqual(Object.keys(u.foodEdits), ['banane']);
  assert.ok(!('hack' in u.foodEdits.banane));
  assert.deepEqual(u.deletedFoods, ['a']);
  assert.deepEqual(u.replacements, { m: { a: 'b' } });
  assert.deepEqual(sanitizeUser('n\'importe quoi'), emptyUser());
});

test('format 2 : relecture sûre de « Ma journée » et du planning (valeurs invalides écartées)', () => {
  const u = sanitizeUser({ day: { active: 0, cheat: false, global: 9, items: [{ meal: 'a', base: 1 }, { meal: 'b', base: -1 }, null, { meal: 3 }] }, plan: { seed: 'x', days: [{ label: 'Lundi', active: 375, cheat: false, meals: [['Dîner', 'a'], 3] }] } });
  assert.deepEqual(u.day, { active: 0, cheat: false, global: 2, items: [{ meal: 'a', base: 1 }] });
  assert.deepEqual(u.plan, { v: 2, seed: 0, month: null, adjust: 1, days: [{ label: 'Lundi', active: 375, cheat: false, seed: 0, adjust: 1, meals: [['Dîner', 'a']], removed: [] }] });
  assert.equal(sanitizeUser({ day: 'non', plan: { days: 'non' } }).day, null);
  assert.equal(sanitizeUser({ day: 'non', plan: { days: 'non' } }).plan, null);
  assert.equal(sanitizeUser({ plan: { days: [{ label: 'Lundi', active: 'x' }] } }).plan, null);
});

test('format 3 : relecture sûre de la semaine type (7 chaînes, sinon null)', () => {
  assert.deepEqual(sanitizeUser({ week: WEEK }).week, WEEK);
  assert.notEqual(sanitizeUser({ week: WEEK }).week, WEEK, 'copie, pas la même liste');
  for (const bad of [undefined, null, 'j-repos', {}, WEEK.slice(0, 6), [...WEEK, 'j-repos'], [...WEEK.slice(0, 6), 3], [...WEEK.slice(0, 6), null]]) {
    assert.equal(sanitizeUser({ week: bad }).week, null, JSON.stringify(bad));
  }
});

test('lot D : un planning sans « adjust » ni « removed » (ancienne forme) se relit à ×1 et sans repas retiré', () => {
  const old = { v: 2, seed: 5, days: [{ label: 'Lundi', active: 375, cheat: false, seed: 7, meals: [['Dîner', 'a']] }] };
  assert.deepEqual(sanitizeUser({ plan: old }).plan, { v: 2, seed: 5, month: null, adjust: 1, days: [{ label: 'Lundi', active: 375, cheat: false, seed: 7, adjust: 1, meals: [['Dîner', 'a']], removed: [] }] });
  const r = parseBackup(JSON.stringify({ app: APP, format: 2, data: { profile: { ...FICTIVE }, meals: [], foods: [], foodEdits: {}, deletedFoods: [], replacements: {}, day: null, plan: old } }));
  assert.equal(r.ok, true);
  assert.equal(r.data.plan.adjust, 1);
  assert.deepEqual(r.data.plan.days[0].removed, []);
});

test('lot D : « removed » invalide ou absent d\'un planning de sauvegarde est écarté', () => {
  const p = sanitizeUser({ plan: { days: [{ label: 'Lundi', active: 375, cheat: false, meals: [], removed: [['Dîner', 'a'], ['Dîner'], 3, null, [1, 'b']] }, { label: 'Mardi', active: 0, cheat: false, meals: [], removed: 'non' }] } }).plan;
  assert.deepEqual(p.days[0].removed, [['Dîner', 'a']]);
  assert.deepEqual(p.days[1].removed, []);
});
