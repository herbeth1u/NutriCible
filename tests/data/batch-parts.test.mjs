// tests/data/batch-parts.test.mjs : champ `batchParts` des repas du recueil (plats à manger en plusieurs fois) : validation, résolution, repas perso et variantes.
// Repas fictifs pour la validation et la résolution ; les quiches du recueil sont vérifiées dans tests/data/quiches.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateData } from '../../scripts/validate-data.mjs';
import { resolveMeal } from '../../src/calc.js';
import { variantOf } from '../../src/variants/bulk.js';
import { batchPartsOf, isBatch } from '../../src/planner/rules.js';
import { world } from '../helpers.mjs';

const clone = (x) => structuredClone(x);
const DINNER = 'din-poulet-courgette-champignons';
const CHEAT = 'pla-cheat-burger';

/** Définition d'un repas fictif tiré d'un repas du recueil, avec les champs de `extra`. */
const fictive = (w, id, extra = {}, from = DINNER) => ({ ...clone(w.mealIdx.get(from).def), id, name: `Plat fictif ${id}`, ...extra });
/** Les données du projet avec les repas `defs` en plus ; erreurs de validation. */
async function errorsWith(defs) {
  const w = await world();
  const d = { foods: clone(w.foods), internal: { schemaVersion: 1, ingredients: clone(w.internal) }, meals: { schemaVersion: 1, meals: [...w.meals.map((m) => clone(m.def)), ...defs(w)] }, days: clone(w.days), config: clone(w.config) };
  return validateData(d).errors;
}

test('validation : batchParts est un entier de 2 à 6', async () => {
  for (const n of [2, 3, 6]) assert.deepEqual(await errorsWith((w) => [fictive(w, 'fic-a', { batchParts: n })]), [], `batchParts: ${n}`);
  for (const bad of [0, 1, 7, 2.5, '3', null, [3]]) {
    const errors = await errorsWith((w) => [fictive(w, 'fic-a', { batchParts: bad })]);
    assert.ok(errors.some((e) => /fic-a/.test(e) && /batchParts/.test(e)), `batchParts: ${JSON.stringify(bad)} refusé`);
  }
});

test('validation : un cheat meal ne se mange pas en plusieurs fois', async () => {
  const errors = await errorsWith((w) => [fictive(w, 'fic-b', { batchParts: 3 }, CHEAT)]);
  assert.ok(errors.some((e) => /fic-b/.test(e) && /cheat meal/.test(e) && /batchParts/.test(e)), errors.join('\n'));
});

test('résolution : batchParts vaut celui de la définition, 0 pour un repas ordinaire', async () => {
  const w = await world();
  assert.equal(resolveMeal(fictive(w, 'fic-a', { batchParts: 3 }), w.ctx).batchParts, 3);
  assert.equal(resolveMeal(fictive(w, 'fic-a'), w.ctx).batchParts, 0);
  assert.ok(w.meals.every((m) => m.batchParts === (w.mealIdx.get(m.id).def.batchParts ?? 0)), 'un repas du recueil a le batchParts de sa définition, 0 sans');
  for (const bad of [0, 1, 7, 2.5, '3', null]) assert.equal(resolveMeal(fictive(w, 'fic-a', { batchParts: bad }), w.ctx).batchParts, 0, `valeur invalide ${JSON.stringify(bad)}`);
  assert.equal(resolveMeal(fictive(w, 'fic-b', { batchParts: 3 }, CHEAT), w.ctx).batchParts, 0, 'un cheat meal reste un repas ordinaire');
  // les totaux sont ceux d'une part : batchParts ne les change pas
  const plain = resolveMeal(fictive(w, 'fic-a'), w.ctx);
  assert.deepEqual(resolveMeal(fictive(w, 'fic-a', { batchParts: 3 }), w.ctx).totals, plain.totals);
});

test('résolution : un repas perso ne reprend pas batchParts', async () => {
  const w = await world();
  assert.equal(resolveMeal({ ...fictive(w, 'perso-a', { batchParts: 3 }), origin: 'perso' }, w.ctx).batchParts, 0);
});

test('variante : la variante d\'un plat en plusieurs fois est un repas ordinaire', async () => {
  const w = await world();
  const base = resolveMeal(fictive(w, 'fic-a', { batchParts: 3 }), w.ctx);
  const oldId = base.lines.find((l) => l.kind === 'food').id;
  const newFoodId = w.foods.foods.find((f) => f.id !== oldId && !base.lines.some((l) => l.id === f.id)).id;
  const ctx = { foodIdx: w.foodIdx, config: w.config, meals: [...w.meals, base] };
  const { draft } = variantOf(base, [{ foodIndex: 0, qty: base.lines[0].qty }], newFoodId, ctx);
  assert.ok(!('batchParts' in draft), 'le brouillon de la variante n\'a pas de batchParts');
  const variant = resolveMeal({ ...draft, id: 'perso-var', origin: 'perso' }, w.ctx);
  assert.equal(variant.batchParts, 0);
  assert.ok(!isBatch(variant));
});

test('batchPartsOf et isBatch : lisent le repas résolu', async () => {
  const w = await world();
  const batch = resolveMeal(fictive(w, 'fic-a', { batchParts: 4 }), w.ctx);
  assert.equal(batchPartsOf(batch), 4);
  assert.ok(isBatch(batch));
  assert.equal(batchPartsOf(w.meals[0]), 0);
  assert.ok(!isBatch(w.meals[0]));
  assert.equal(batchPartsOf(undefined), 0, 'repas introuvable : ordinaire');
  assert.ok(!isBatch(undefined));
});
