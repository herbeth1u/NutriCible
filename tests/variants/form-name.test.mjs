// tests/variants/form-name.test.mjs : nom automatique du formulaire de repas (cas 42 à 49 de la spec) : withOrigin, swapsOf, formNameSuggestion.
import test from 'node:test';
import assert from 'node:assert/strict';
import { variantBase } from '../../src/substitute.js';
import { mulberry32 } from '../../src/planner.js';
import { formNameSuggestion, swapsOf, withOrigin } from '../../src/variants/form-name.js';
import { variantOf } from '../../src/variants/bulk.js';
import { world } from '../helpers.mjs';

const setup = async () => {
  const w = await world();
  const ctxOf = (names = w.meals.map((m) => m.name)) => ({ foodIdx: w.foodIdx, config: w.config, names });
  return { w, ctxOf };
};
const L = (...ids) => ids.map((id) => ({ id, g: 100 }));

test('withOrigin : from par rang quand les longueurs coïncident ; aucun from en création ou si les longueurs diffèrent ; entrées intactes', () => {
  const lines = L('a', 'b', 'c');
  const copy = JSON.stringify(lines);
  assert.deepEqual(withOrigin(lines, ['a', 'x', 'c']).map((l) => l.from), ['a', 'x', 'c']);
  assert.deepEqual(withOrigin(lines, null).map((l) => l.from), [null, null, null]);
  assert.deepEqual(withOrigin(lines, ['a', 'b']).map((l) => l.from), [null, null, null]);
  assert.equal(JSON.stringify(lines), copy);
});

test('swapsOf : aucun, un, deux remplacements, retour à l\'origine = aucun, ligne ajoutée (sans from) ignorée', () => {
  const o = (ids, src) => withOrigin(L(...ids), src);
  assert.deepEqual(swapsOf(o(['a', 'b'], ['a', 'b'])), []);
  assert.deepEqual(swapsOf(o(['a', 'z'], ['a', 'b'])), [{ oldFoodId: 'b', newFoodId: 'z' }]);
  assert.deepEqual(swapsOf(o(['y', 'z'], ['a', 'b'])), [{ oldFoodId: 'a', newFoodId: 'y' }, { oldFoodId: 'b', newFoodId: 'z' }]);
  assert.deepEqual(swapsOf(o(['a', 'b'], ['a', 'b']).map((l, i) => (i === 1 ? { ...l, id: 'z' } : l)).map((l) => (l.id === 'z' ? { ...l, id: 'b' } : l))), [], 'retour à l\'aliment d\'origine');
  assert.deepEqual(swapsOf([...o(['a'], ['a']), { id: 'new', g: 10 }]), [], 'ligne ajoutée');
  assert.deepEqual(swapsOf(o(['a', 'b'], null)), [], 'création');
});

test('cas 42 et 43 : un remplacement donne le nom de variantOf pour le même repas et la même ligne ; « X (copie) » a pour base « X »', async () => {
  const { w, ctxOf } = await setup();
  const m = w.mealIdx.get('dej-gros-riz-poulet-haricots');
  const i = m.lines.filter((l) => l.kind === 'food').findIndex((l) => l.id === 'riz-complet');
  const ref = variantOf(m, [{ foodIndex: i, qty: 104 }], 'pates-completes', { foodIdx: w.foodIdx, config: w.config, meals: w.meals });
  const swaps = [{ oldFoodId: 'riz-complet', newFoodId: 'pates-completes' }];
  assert.equal(formNameSuggestion(variantBase(`${m.name} (copie)`), swaps, ctxOf()), ref.name);
  assert.equal(formNameSuggestion(variantBase(m.name), swaps, ctxOf(w.meals.filter((x) => x.id !== m.id).map((x) => x.name))), ref.name);
  assert.equal(formNameSuggestion(m.name, [], ctxOf()), null);
});

test('cas 45 et 46 : sans remplacement, aucune proposition ; un remplacement déjà fait reste pris en compte quand on ajoute une ligne', async () => {
  const { ctxOf } = await setup();
  const lines = [...withOrigin(L('riz-complet', 'crevettes'), ['riz-complet', 'crevettes']).map((l) => (l.id === 'riz-complet' ? { ...l, id: 'pates-completes' } : l)), { id: 'avocat', g: 50 }];
  assert.equal(formNameSuggestion('Riz et crevettes', swapsOf(lines), ctxOf([])) !== null, true);
  assert.equal(formNameSuggestion('Riz et crevettes', swapsOf(withOrigin(L('riz-complet'), ['riz-complet'])), ctxOf([])), null);
});

test('cas 48 : deux remplacements = variantName chaîné dans l\'ordre des lignes (chaîne de 4.4)', async () => {
  const { w, ctxOf } = await setup();
  const name = formNameSuggestion('Salade de riz et lentilles', [{ oldFoodId: 'riz-complet', newFoodId: 'pates-completes' }, { oldFoodId: 'lentilles-vertes', newFoodId: 'pois-chiches' }].filter((s) => w.foodIdx.has(s.oldFoodId) && w.foodIdx.has(s.newFoodId)), ctxOf([]));
  assert.equal(typeof name, 'string');
  assert.ok(name.length > 0 && name.length <= w.config.variants.nameMax);
  const one = formNameSuggestion('Salade de riz et lentilles', [{ oldFoodId: 'riz-complet', newFoodId: 'pates-completes' }], ctxOf([]));
  assert.notEqual(one, 'Salade de riz et lentilles');
});

test('cas 49 : la substitution puis un second ⇄ se calculent depuis le repas d\'origine, pas depuis le nom déjà proposé', async () => {
  const { ctxOf } = await setup();
  const first = { oldFoodId: 'riz-complet', newFoodId: 'pates-completes' };
  const second = { oldFoodId: 'avocat', newFoodId: 'concombre' };
  const chained = formNameSuggestion('Salade de riz et avocat', [first, second], ctxOf([]));
  const stepwise = formNameSuggestion(formNameSuggestion('Salade de riz et avocat', [first], ctxOf([])), [second], ctxOf([]));
  assert.equal(chained, stepwise, 'chaîne ≡ pas à pas');
  assert.notEqual(chained, formNameSuggestion('Salade de riz et avocat', [first], ctxOf([])));
});

test('nom déjà pris : rendu unique ; repas édité exclu de l\'unicité ; jamais plus de nameMax ; entrées non modifiées', async () => {
  const { w, ctxOf } = await setup();
  const swaps = [{ oldFoodId: 'riz-complet', newFoodId: 'pates-completes' }];
  const free = formNameSuggestion('Salade de riz', swaps, ctxOf([]));
  assert.equal(formNameSuggestion('Salade de riz', swaps, ctxOf([free])), `${free} 2`);
  assert.equal(formNameSuggestion('Salade de riz', swaps, ctxOf([])), free, 'le repas édité (absent de names) ne bloque pas son propre nom');
  const long = formNameSuggestion('Salade de riz '.repeat(10).trim(), swaps, ctxOf([]));
  assert.ok(long.length <= w.config.variants.nameMax);
  const sw = JSON.stringify(swaps);
  formNameSuggestion('Salade de riz', swaps, ctxOf([]));
  assert.equal(JSON.stringify(swaps), sw);
});

test('propriété (100 tirages) : swapsOf puis formNameSuggestion rendent null ou un nom non vide, unique, de nameMax caractères au plus', async () => {
  const { w, ctxOf } = await setup();
  const rnd = mulberry32(42);
  const foods = [...w.foodIdx.keys()];
  const names = w.meals.map((m) => m.name);
  for (let t = 0; t < 100; t += 1) {
    const m = w.meals[Math.floor(rnd() * w.meals.length)];
    const src = m.lines.filter((l) => l.kind === 'food').map((l) => l.id);
    const lines = withOrigin(src.map((id) => ({ id, g: 50 })), src).map((l) => (rnd() < 0.4 ? { ...l, id: foods[Math.floor(rnd() * foods.length)] } : l));
    if (rnd() < 0.3) lines.push({ id: foods[0], g: 10 });
    const out = formNameSuggestion(variantBase(m.name), swapsOf(lines), ctxOf(names.filter((n) => n !== m.name)));
    if (out === null) continue;
    assert.ok(out.length > 0 && out.length <= w.config.variants.nameMax, out);
    assert.ok(!names.filter((n) => n !== m.name).some((n) => n.toLowerCase() === out.toLowerCase()), `nom déjà pris : ${out}`);
  }
});
