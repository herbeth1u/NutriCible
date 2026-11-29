import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeBackup } from '../../src/backup.js';
import { food, meal, user } from './fixtures.mjs';
import { FICTIVE } from '../helpers.mjs';

test('fusion : tout remplacer', () => {
  const cur = user({ meals: [meal('a', 'A')] });
  const inc = user({ meals: [meal('b', 'B')] });
  const { user: out } = mergeBackup(cur, inc, 'replace-all');
  assert.deepEqual(out.meals.map((m) => m.id), ['b']);
});

test('fusion : conflits de nom — garder l\'existant, remplacer, ou renommer', () => {
  const cur = user({ meals: [meal('a', 'Mon repas', [['kiwi', 10]])], foods: [food('f1', 'Mon aliment', 100)] });
  const inc = user({ meals: [meal('b', 'mon REPAS', [['banane', 99]]), meal('c', 'Nouveau')], foods: [food('f9', 'Mon aliment', 200), food('f8', 'Autre', 50)] });

  const keep = mergeBackup(cur, inc, 'keep');
  assert.deepEqual(keep.user.meals.map((m) => m.name), ['Mon repas', 'Nouveau']);
  assert.deepEqual(keep.user.meals[0].items, [['kiwi', 10]]);
  assert.equal(keep.user.foods.find((f) => f.id === 'f1').per100.kcal, 100);
  assert.equal(keep.report.skippedMeals, 1);
  assert.equal(keep.report.addedMeals, 1);
  assert.equal(keep.report.skippedFoods, 1);

  const rep = mergeBackup(cur, inc, 'replace');
  assert.equal(rep.user.meals.length, 2);
  assert.deepEqual(rep.user.meals.find((m) => m.id === 'a').items, [['banane', 99]]);
  assert.equal(rep.user.foods.find((f) => f.id === 'f1').per100.kcal, 200);
  assert.equal(rep.report.replacedMeals, 1);

  const ren = mergeBackup(cur, inc, 'rename');
  assert.equal(ren.user.meals.length, 3);
  assert.ok(ren.user.meals.some((m) => m.name === 'mon REPAS (importé)'));
  assert.equal(new Set(ren.user.meals.map((m) => m.id)).size, 3);
  assert.equal(ren.user.foods.length, 3);
  assert.equal(ren.report.renamedMeals, 1);
  assert.equal(ren.report.renamedFoods, 1);
});

test('fusion : les repas importés suivent les aliments perso renommés ou fusionnés', () => {
  const cur = user({ foods: [food('f1', 'Mon aliment')] });
  const inc = user({ foods: [food('f9', 'Mon aliment')], meals: [meal('m', 'Repas', [['f9', 40]])] });
  assert.deepEqual(mergeBackup(cur, inc, 'keep').user.meals[0].items, [['f1', 40]]);
  const ren = mergeBackup(cur, inc, 'rename').user;
  const copy = ren.foods.find((f) => f.name === 'Mon aliment (importé)');
  assert.deepEqual(ren.meals[0].items, [[copy.id, 40]]);
});

test('fusion : un nom déjà pris par le recueil force le renommage', () => {
  const cur = user();
  const inc = user({ foods: [food('f', 'Banane')], meals: [meal('m', 'Porridge copieux banane chia et noix')] });
  const reserved = { foods: new Set(['banane']), meals: new Set(['porridge copieux banane chia et noix']) };
  const { user: out, report } = mergeBackup(cur, inc, 'keep', reserved);
  assert.equal(out.foods[0].name, 'Banane (importé)');
  assert.equal(out.meals[0].name, 'Porridge copieux banane chia et noix (importé)');
  assert.equal(report.renamedFoods, 1);
});

test('fusion : modifications, suppressions, remplacements et profil', () => {
  const cur = user({ profile: { ...FICTIVE, age: 31 }, foodEdits: { banane: { note: 'a' } }, deletedFoods: ['kiwi'], replacements: { m1: { a: 'b' } } });
  const inc = user({ profile: { ...FICTIVE, age: 40, weightMinKg: 70 }, foodEdits: { banane: { note: 'b' }, dattes: { note: 'c' } }, deletedFoods: ['kiwi', 'melon'], replacements: { m1: { a: 'z', c: 'd' } } });
  const keep = mergeBackup(cur, inc, 'keep').user;
  assert.equal(keep.foodEdits.banane.note, 'a');
  assert.equal(keep.foodEdits.dattes.note, 'c');
  assert.deepEqual(keep.deletedFoods.sort(), ['kiwi', 'melon']);
  assert.deepEqual(keep.replacements.m1, { a: 'b', c: 'd' });
  assert.equal(keep.profile.age, 31);
  assert.equal(keep.profile.weightMinKg, 70, 'les champs vides sont complétés');
  const rep = mergeBackup(cur, inc, 'replace').user;
  assert.equal(rep.foodEdits.banane.note, 'b');
  assert.deepEqual(rep.replacements.m1, { a: 'z', c: 'd' });
  assert.equal(rep.profile.age, 40);
});

test('fusion : ne modifie pas les objets passés en paramètre', () => {
  const cur = user({ meals: [meal('a', 'A')] });
  const inc = user({ meals: [meal('b', 'A')] });
  const snapshot = JSON.stringify([cur, inc]);
  mergeBackup(cur, inc, 'replace');
  mergeBackup(cur, inc, 'rename');
  assert.equal(JSON.stringify([cur, inc]), snapshot);
});
