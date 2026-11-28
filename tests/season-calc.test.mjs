import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/calc.js';
import { world } from './helpers.mjs';

// ------------------------------------------------------------------ fenêtre de mois : seasonMonths
test('seasonMonths : null sans fenêtre, fenêtre seule, intersection de deux fenêtres, [] si disjointes', async () => {
  const w = await world();
  const foods = [
    { id: 'f-libre', name: 'Libre', type: 'Autres', per100: { kcal: 100, protein: 1, carbs: 1, fat: 1, fiber: 1 } },
    { id: 'f-ete', name: 'Été', type: 'Autres', season: 'ete', months: [5, 6, 7, 8], per100: { kcal: 100, protein: 1, carbs: 1, fat: 1, fiber: 1 } },
    { id: 'f-fin', name: 'Fin', type: 'Autres', season: 'ete', months: [7, 8, 9], per100: { kcal: 100, protein: 1, carbs: 1, fat: 1, fiber: 1 } },
    { id: 'f-hiver', name: 'Hiver', type: 'Autres', season: 'automne-hiver', months: [1, 11, 12], per100: { kcal: 100, protein: 1, carbs: 1, fat: 1, fiber: 1 } },
  ];
  const idx = C.buildFoodIndex({ foods, internal: w.internal });
  const ctx = { foodIdx: idx, internalIdx: w.internalIdx, config: w.config };
  const m = (items) => C.resolveMeal({ id: 'm', name: 'M', category: 'Déjeuner', contexts: [], items }, ctx);
  assert.equal(m([['f-libre', 100]]).seasonMonths, null);
  assert.deepEqual(m([['f-libre', 100], ['f-ete', 100]]).seasonMonths, [5, 6, 7, 8]);
  assert.deepEqual(m([['f-ete', 100], ['f-fin', 100]]).seasonMonths, [7, 8]);
  assert.deepEqual(m([['f-ete', 100], ['f-hiver', 100]]).seasonMonths, []);
});

test('seasonMonths : une retouche months remplace la fenêtre du recueil, months: null la supprime', async () => {
  const w = await world();
  const foods = [{ id: 'f-ete', name: 'Été', type: 'Autres', season: 'ete', months: [5, 6, 7, 8], per100: { kcal: 100, protein: 1, carbs: 1, fat: 1, fiber: 1 } }];
  const resolve = (edits) => {
    const idx = C.buildFoodIndex({ foods, internal: w.internal, edits });
    return C.resolveMeal({ id: 'm', name: 'M', category: 'Déjeuner', contexts: [], items: [['f-ete', 100]] }, { foodIdx: idx, internalIdx: w.internalIdx, config: w.config });
  };
  assert.deepEqual(resolve({}).seasonMonths, [5, 6, 7, 8]);
  assert.deepEqual(resolve({ 'f-ete': { months: [3, 4] } }).seasonMonths, [3, 4]);
  assert.equal(resolve({ 'f-ete': { months: null } }).seasonMonths, null);
  assert.deepEqual(resolve({ 'f-ete': { months: null } }).seasons, ['ete'], 'le tag Saisonnier ne dépend que de `season`');
});
