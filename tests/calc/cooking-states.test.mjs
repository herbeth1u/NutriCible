import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../src/calc.js';
import { near, world } from '../helpers.mjs';

const pates = { id: 'p', name: 'Pâtes', state: 'cuit', coef: 2.4, per100: { kcal: 145, protein: 5.6, carbs: 27, fat: 1, fiber: 4.2 } };

const poulet = { id: 'c', name: 'Poulet', state: 'cru', coef: 0.75, per100: { kcal: 108, protein: 22.5, carbs: 0.1, fat: 1.8, fiber: 0 } };

test('cru/cuit : conversion des quantités dans les deux sens', () => {
  near(assert, C.convertQty(pates, 240, 'cuit', 'cru'), 100);
  near(assert, C.convertQty(pates, 100, 'cru', 'cuit'), 240);
  near(assert, C.convertQty(poulet, 100, 'cru', 'cuit'), 75);
  near(assert, C.convertQty(poulet, 75, 'cuit', 'cru'), 100);
  assert.equal(C.convertQty({ ...pates, coef: undefined }, 100, 'cuit', 'cru'), 100); // pas ⇄ : inchangé
});

test('cru/cuit : valeurs pour 100 g dérivées par le coefficient', () => {
  const raw = C.per100In(pates, 'cru');
  near(assert, raw.kcal, 145 * 2.4);
  assert.equal(C.per100In(pates, 'cuit'), pates.per100);
  const cooked = C.per100In(poulet, 'cuit');
  near(assert, cooked.protein, 22.5 / 0.75);
  // aller-retour : saisir dans l'autre état puis revenir à l'état de référence
  const back = C.per100ToRef(pates, 'cru', raw);
  near(assert, back.kcal, pates.per100.kcal);
  near(assert, back.fiber, pates.per100.fiber);
});

test('cru/cuit : les macros ne changent pas quel que soit l\'état affiché (tous les aliments ⇄)', async () => {
  const w = await world();
  let n = 0;
  for (const f of w.foodIdx.values()) {
    if (!f.convertible) continue;
    n += 1;
    const other = C.otherState(f.state);
    const qty = 137;
    const a = C.scale(f.per100, qty / 100);
    const b = C.scale(C.per100In(f, other), C.convertQty(f, qty, f.state, other) / 100);
    for (const k of C.MACRO_KEYS) near(assert, a[k], b[k], 1e-9);
  }
  assert.ok(n >= 15, `${n} aliments ⇄ attendus`);
});

test('cru/cuit : « surgelé » est le côté cru (aliment ⇄ dont l\'état de référence est surgelé)', async () => {
  const w = await world();
  const m = w.foodIdx.get('melange-mangue-ananas-surgele');
  assert.ok(m.convertible, 'mélange surgelé ⇄');
  assert.equal(m.state, 'surgelé');
  assert.equal(C.weighState(m), 'cru', 'pesé surgelé = côté cru');
  assert.equal(C.otherState('surgelé'), 'cuit');
  assert.equal(C.otherState('cuit'), 'cru');
  // surgelé → cuit : le poids est multiplié par coef ; surgelé ↔ cru : aucune conversion
  near(assert, C.convertQty(m, 100, 'surgelé', 'cuit'), 100 * m.coef);
  near(assert, C.convertQty(m, 100 * m.coef, 'cuit', 'surgelé'), 100);
  near(assert, C.convertQty(m, 100, 'surgelé', 'cru'), 100);
  assert.equal(C.per100In(m, 'cru'), m.per100);
  assert.equal(C.per100In(m, 'surgelé'), m.per100);
  // les valeurs pour 100 g cuit sont plus concentrées ; la portion garde les mêmes macros
  const cuit = C.per100In(m, 'cuit');
  near(assert, cuit.kcal, m.per100.kcal / m.coef);
  const a = C.scale(m.per100, 150 / 100);
  const b = C.scale(cuit, C.convertQty(m, 150, 'surgelé', 'cuit') / 100);
  for (const k of C.MACRO_KEYS) near(assert, a[k], b[k], 1e-9);
  const back = C.per100ToRef(m, 'cuit', cuit);
  for (const k of C.MACRO_KEYS) near(assert, back[k], m.per100[k], 1e-9);
  assert.equal(C.stateLabel(m, 'cru'), 'surgelé');
  assert.equal(C.stateLabel(m, 'cuit'), 'cuit');
  assert.equal(C.stateLabel(w.foodIdx.get('pomme'), 'cru'), 'cru');
  assert.equal(C.isConvertible({ state: 'surgelé', coef: 0.8 }), true);
  assert.equal(C.isConvertible({ state: 'surgelé' }), false);
  assert.equal(C.isConvertible({ state: 'égoutté', coef: 0.8 }), false);
});

test('cru/cuit : fruits existants ⇄ (banane, fruits rouges et fraises surgelés), valeurs pour 100 g inchangées', async () => {
  const w = await world();
  // valeurs d'origine (avant l'ajout de coef et weigh) : elles ne doivent jamais bouger
  const ref = {
    banane: { state: 'cru', per100: { kcal: 94, protein: 1, carbs: 20.5, fat: 0.2, fiber: 2.1 } },
    'fruits-rouges-surgeles': { state: 'surgelé', per100: { kcal: 42, protein: 1, carbs: 6.4, fat: 0.49, fiber: 3.1 } },
    'fraises-surgelees': { state: 'surgelé', per100: { kcal: 39, protein: 0.6, carbs: 6, fat: 0.25, fiber: 3.8 } },
  };
  for (const [id, r] of Object.entries(ref)) {
    const f = w.foodIdx.get(id);
    assert.ok(f.convertible, `${id} ⇄`);
    assert.equal(f.state, r.state, `${id} : état de référence inchangé`);
    assert.equal(C.weighState(f), 'cru', `${id} : pesé avant cuisson`);
    assert.ok(f.coef > 0 && f.coef < 1, `${id} : coef de cuisson < 1`);
    assert.deepEqual(f.per100, r.per100, `${id} : per100 inchangé`);
    // surgelé/cru → cuit : le poids baisse, la portion garde les mêmes macros
    const cuit = C.per100In(f, 'cuit');
    near(assert, cuit.kcal, r.per100.kcal / f.coef);
    near(assert, C.convertQty(f, 100, f.state, 'cuit'), 100 * f.coef);
  }
  assert.equal(C.stateLabel(w.foodIdx.get('fraises-surgelees'), 'cru'), 'surgelé');
  assert.equal(C.stateLabel(w.foodIdx.get('banane'), 'cru'), 'cru');
  // les fruits jugés non cuisables restent à un seul état
  for (const id of ['kiwi', 'dattes', 'clementine', 'melon', 'litchis-frais', 'litchis-conserve', 'pamplemousse', 'pruneaux', 'baies-goji']) {
    assert.equal(w.foodIdx.get(id).convertible, false, `${id} non ⇄`);
  }
  // une modification utilisateur des valeurs garde coef, pesée et état (la fusion n'efface pas les nouveaux champs)
  const e = await world({ edits: { banane: { per100: { kcal: 90, protein: 1, carbs: 19.5, fat: 0.2, fiber: 2.1 } }, 'fraises-surgelees': { note: 'ma note' } } });
  const b = e.foodIdx.get('banane');
  assert.equal(b.per100.kcal, 90);
  assert.ok(b.convertible && b.coef === 0.85 && b.weigh === 'cru' && b.state === 'cru');
  const fr = e.foodIdx.get('fraises-surgelees');
  assert.ok(fr.convertible && fr.coef === 0.8 && fr.weigh === 'cru' && fr.state === 'surgelé');
  assert.equal(fr.note, 'ma note');
});

test('cru/cuit : une modification utilisateur des valeurs garde coef, pesée et état surgelé', async () => {
  const w = await world({ edits: { 'melange-mangue-ananas-surgele': { per100: { kcal: 60, protein: 0.6, carbs: 12, fat: 0.5, fiber: 1.5 } }, pomme: { note: 'ma note' } } });
  const m = w.foodIdx.get('melange-mangue-ananas-surgele');
  assert.equal(m.per100.kcal, 60);
  assert.equal(m.state, 'surgelé');
  assert.equal(m.coef, 0.8);
  assert.equal(m.weigh, 'cru');
  assert.equal(m.convertible, true);
  const p = w.foodIdx.get('pomme');
  assert.equal(p.note, 'ma note');
  assert.ok(p.coef > 0 && p.season === 'automne-hiver' && p.portion.g === 150);
});

test('cru/cuit : un repas garde les mêmes totaux, ligne par ligne', async () => {
  const w = await world();
  const m = w.mealIdx.get('din-poulet-courgette-champignons');
  let total = C.zero();
  for (const l of m.lines) {
    const f = l.food;
    const state = f.convertible ? C.otherState(f.state) : f.state;
    const q = C.convertQty(f, l.qty, f.state, state);
    total = C.add(total, C.scale(C.per100In(f, state), q / 100));
  }
  for (const k of C.MACRO_KEYS) near(assert, total[k], m.totals[k], 1e-9);
});

test('Ma journée : portions et bascule cru/cuit, les totaux ne changent pas', async () => {
  const w = await world();
  const items = [{ meal: 'din-poulet-courgette-champignons', factor: 1.25 }, { meal: 'din-saumon-butternut-riz', factor: 0.75 }];
  const ref = C.dayTotals(items, w.mealIdx).totals;
  let total = C.zero();
  for (const it of items) {
    for (const l of w.mealIdx.get(it.meal).lines) {
      const f = l.food;
      const state = f.convertible ? C.otherState(f.state) : f.state; // état opposé affiché
      total = C.add(total, C.scale(C.per100In(f, state), C.convertQty(f, l.qty * it.factor, f.state, state) / 100));
    }
  }
  for (const k of C.MACRO_KEYS) near(assert, total[k], ref[k], 1e-9);
});
