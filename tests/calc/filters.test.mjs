import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../src/calc.js';
import { world } from '../helpers.mjs';

test('filtres : ET entre groupes, OU au sein d\'un groupe', async () => {
  const { meals } = await world();
  const f = (o) => C.filterMeals(meals, { ...C.defaultFilters(), ...o });
  const cats = f({ categories: ['Dîner'] });
  assert.ok(cats.length >= 8 && cats.every((m) => m.category === 'Dîner'));
  const two = f({ categories: ['Dîner', 'Déjeuner'] });
  assert.equal(two.length, cats.length + f({ categories: ['Déjeuner'] }).length);
  const and = f({ categories: ['Dîner'], tags: ['Abats'] });
  assert.ok(and.length > 0 && and.length < cats.length && and.every((m) => m.tags.includes('Abats')));
  assert.equal(f({ categories: ['Collation'], tags: ['Abats'] }).length, 0);
  assert.ok(f({ foods: ['saumon'] }).every((m) => m.lines.some((l) => l.id === 'saumon')));
  assert.ok(f({ foods: ['saumon', 'colin'] }).length > f({ foods: ['saumon'] }).length);
  assert.ok(f({ foodTypes: ['Légumineuses'] }).every((m) => m.lines.some((l) => l.food?.type === 'Légumineuses')));
  assert.ok(f({ densities: ['leger'] }).every((m) => m.density.id === 'leger'));
  assert.ok(f({ origins: ['Perso'] }).length === 0);
  assert.ok(f({ contexts: ['Petit-déjeuner de sortie longue'] }).length >= 5);
  assert.ok(f({ tags: ['Saisonnier'] }).every((m) => m.seasons.length > 0));
  assert.ok(f({ tags: ['Saisonnier'] }).length >= 5);
});

test('filtres numériques : kcal, protéines, glucides, fibres, temps', async () => {
  const { meals } = await world();
  const f = (o) => C.filterMeals(meals, { ...C.defaultFilters(), ...o });
  assert.ok(f({ kcalMin: 500, kcalMax: 600 }).every((m) => C.roundDisplay(m.totals.kcal) >= 500 && C.roundDisplay(m.totals.kcal) <= 600));
  assert.ok(f({ proteinMin: 40 }).every((m) => C.roundDisplay(m.totals.protein) >= 40));
  assert.ok(f({ fiberMax: 6 }).every((m) => C.roundDisplay(m.totals.fiber) <= 6));
  assert.ok(f({ fiberMin: 15 }).every((m) => C.roundDisplay(m.totals.fiber) >= 15));
  assert.ok(f({ carbsMin: 80, carbsMax: 100 }).every((m) => C.roundDisplay(m.totals.carbs) >= 80 && C.roundDisplay(m.totals.carbs) <= 100));
  // la comparaison porte sur la valeur affichée : 504,4 kcal s'affiche « 504 », donc passe un filtre « min 504 » mais pas « min 505 »
  const probe = { id: 'probe', name: 'probe', category: 'Déjeuner', contexts: [], tags: [], lines: [], origin: 'Recueil', time: 0, density: { id: 'x' }, totals: { kcal: 504.4, protein: 24.6, carbs: 0, fat: 0, fiber: 6.4 } };
  const g = (o) => C.filterMeals([probe], { ...C.defaultFilters(), ...o }).length;
  assert.equal(g({ kcalMin: 504 }), 1);
  assert.equal(g({ kcalMin: 505 }), 0);
  assert.equal(g({ kcalMax: 504 }), 1);
  assert.equal(g({ proteinMin: 25 }), 1); // 24,6 → 25
  assert.equal(g({ fiberMax: 6 }), 1); // 6,4 → 6
  assert.ok(f({ timeMax: 5 }).every((m) => (m.time ?? 0) <= 5));
  assert.equal(f({ kcalMin: '', kcalMax: null }).length, meals.length);
});

test('recherche texte : nom, ingrédients, tags, sans accents ni casse', async () => {
  const { meals } = await world();
  const q = (s) => C.filterMeals(meals, { ...C.defaultFilters(), q: s });
  assert.ok(q('oeufs').length > 0 && q('ŒUFS').length === q('oeufs').length);
  assert.ok(q('cancoillotte').some((m) => m.lines.some((l) => l.id === 'cancoillotte')));
  assert.ok(q('abats').every((m) => m.tags.includes('Abats') || m.name.toLowerCase().includes('abats')));
  assert.ok(q('saumon concombre').every((m) => /saumon/i.test(m.name) || m.lines.some((l) => l.id === 'saumon')));
  assert.equal(q('zzzzzz').length, 0);
});

test('tri : par kcal croissant et décroissant, par nom', async () => {
  const { meals } = await world();
  const asc = C.sortMeals(meals, 'kcal', 1).map((m) => m.totals.kcal);
  assert.deepEqual(asc, [...asc].sort((a, b) => a - b));
  const desc = C.sortMeals(meals, 'protein', -1).map((m) => m.totals.protein);
  assert.deepEqual(desc, [...desc].sort((a, b) => b - a));
  const names = C.sortMeals(meals, 'name', 1).map((m) => m.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, 'fr')));
});
