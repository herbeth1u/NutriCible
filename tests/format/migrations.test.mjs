import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMAT, MIGRATIONS, RAW_REFERENCE, STORED_KEYS, migrate, migrateLocal } from '../../src/store/format/migrations.js';
import { emptyUser } from '../../src/store/format/sanitize.js';
import { APP, fromFile, toFile } from './files.mjs';
import { meal, user, day, WEEK, plan, current } from './fixtures.mjs';
import { FICTIVE } from '../helpers.mjs';

// Les aliments ⇄ du recueil qui étaient en référence « cuit » passent en « cru » : les quantités (repas perso, retouches) et les valeurs pour 100 g modifiées
// par l'utilisateur sont converties une fois, sans changer les macros d'une portion.
const near2 = (a, b, eps = 0.011) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

test('migrations : un ancien format (0) est amené au format courant', () => {
  const old = { app: APP, data: { profile: {}, meals: [], foods: [] } };
  const data = migrate(old);
  assert.deepEqual(data.replacements, {});
  const r = fromFile(JSON.stringify(old));
  assert.equal(r.ok, true);
  assert.deepEqual(r.data, emptyUser());
});

test('format 2 : une sauvegarde de format 1 est migrée (pas de « Ma journée » ni de planning, rien d\'autre ne change)', () => {
  const v1 = { app: APP, format: 1, exportedAt: '2026-11-20T10:00:00.000Z', data: { profile: { ...FICTIVE }, meals: [meal('m', 'Ok')], foods: [], foodEdits: {}, deletedFoods: ['kiwi'], replacements: { a: { b: 'c' } } } };
  const r = fromFile(JSON.stringify(v1));
  assert.equal(r.ok, true);
  assert.equal(r.data.day, null);
  assert.equal(r.data.plan, null);
  assert.deepEqual(r.data.meals.map((m) => m.id), ['m']);
  assert.deepEqual(r.data.replacements, { a: { b: 'c' } });
  assert.equal(r.data.profile.age, FICTIVE.age);
  assert.deepEqual(migrate(v1).day, null);
  assert.deepEqual(migrate({ app: APP, format: 0, data: {} }).plan, null, 'la migration enchaîne 0 → 1 → 2');
  assert.equal(r.data.week, null, '… et 2 → 3');
});

test('format 3 : une sauvegarde de format 2 est migrée (semaine type d\'origine = null, rien d\'autre ne change)', () => {
  const v2 = { app: APP, format: 2, exportedAt: '2026-11-20T10:00:00.000Z', data: { profile: { ...FICTIVE }, meals: [meal('m', 'Ok')], foods: [], foodEdits: {}, deletedFoods: [], replacements: {}, day: day(), plan: plan() } };
  assert.equal(migrate(v2).week, null);
  const r = fromFile(JSON.stringify(v2));
  assert.equal(r.ok, true);
  assert.equal(r.data.week, null);
  assert.deepEqual(r.data.day, day());
  assert.deepEqual(r.data.plan, current(plan()));
  assert.deepEqual(r.data.meals.map((m) => m.id), ['m']);
  assert.deepEqual(MIGRATIONS[2]({ week: WEEK }).week, WEEK, 'une semaine déjà présente est gardée');
  assert.equal(migrate({ app: APP, format: 0, data: {} }).week, null);
});

test('format 4 : une migration 3 → 4 explicite existe (aucune retouche dans un fichier de format 3)', () => {
  assert.ok(FORMAT >= 4);
  assert.equal(typeof MIGRATIONS[3], 'function');
  const d = { profile: { ...FICTIVE }, day: day(), plan: plan() };
  assert.deepEqual(MIGRATIONS[3](d), d);
});

test('format 4 : un fichier de format 3 (planning et journée) s\'importe sans retouche et donne les mêmes données qu\'avant', () => {
  const v3 = { app: APP, format: 3, exportedAt: '2026-11-27T10:00:00.000Z', data: { profile: { ...FICTIVE }, meals: [meal('m', 'Ok')], foods: [], foodEdits: {}, deletedFoods: [], replacements: {}, day: day(), plan: plan(), week: WEEK } };
  const r = fromFile(JSON.stringify(v3));
  assert.equal(r.ok, true);
  assert.deepEqual(r.data.plan, current(plan()));
  assert.deepEqual(r.data.day, day());
  assert.ok(r.data.plan.days.every((d) => !('tweaks' in d)));
  assert.ok(r.data.day.items.every((it) => !('tweaks' in it)));
  assert.equal(JSON.stringify(r.data.plan), JSON.stringify(current(plan())), 'octet pour octet (seule la clé month: null est ajoutée)');
  assert.deepEqual(migrate(v3).plan, v3.data.plan);
});

test('format 5 : RAW_REFERENCE couvre les aliments passés en cru, avec les coefficients du recueil', async () => {
  const { loadData } = await import('../../scripts/validate-data.mjs');
  const foods = (await loadData()).foods.foods;
  for (const [id, coef] of Object.entries(RAW_REFERENCE)) {
    const f = foods.find((x) => x.id === id);
    assert.ok(f, `${id} existe`);
    assert.equal(f.coef, coef, `${id} : même coefficient que data/foods/`);
    assert.equal(f.state, 'cru', `${id} : référence cru dans le recueil`);
    assert.equal(f.weigh, 'cuit', `${id} : pesée habituelle cuite`);
  }
  // aucun aliment ⇄ du recueil n'est resté en référence cuit
  assert.deepEqual(foods.filter((f) => f.state === 'cuit' && f.coef).map((f) => f.id), []);
});

test('format 5 : migration 4 → 5 des repas perso, des valeurs modifiées et des retouches (cuit → cru)', () => {
  const v4 = {
    app: APP, format: 4, exportedAt: '2026-11-28T10:00:00.000Z',
    data: {
      profile: { ...FICTIVE },
      meals: [meal('perso-m1', 'Mon repas', [['pates-completes', 240], ['courgette', 170], ['filet-poulet', 120], ['perso-f1', 50]])],
      foods: [], deletedFoods: [], replacements: {},
      foodEdits: { 'riz-complet': { per100: { kcal: 130, protein: 3, carbs: 27, fat: 1, fiber: 2 } }, 'filet-poulet': { per100: { kcal: 110, protein: 22, carbs: 0, fat: 2, fiber: 0 } }, 'oignon': { note: 'x' } },
      day: day([{ meal: 'perso-m1', base: 1, tweaks: [[0, 'pates-completes', 288], [2, 'filet-poulet', 90]] }]),
      plan: plan({ days: [{ label: 'Lundi', active: 375, cheat: false, seed: 7, adjust: 1, meals: [['Dîner', 'perso-m1']], removed: [], tweaks: [['Dîner', 'perso-m1', 1, 'courgette', 85], ['Dîner', 'perso-m1', 2, 'filet-poulet', 100]] }] }),
    },
  };
  const r = fromFile(JSON.stringify(v4));
  assert.equal(r.ok, true);
  const items = r.data.meals[0].items;
  near2(items[0][1], 240 / 2.4); near2(items[1][1], 170 / 0.85);
  assert.deepEqual(items[2], ['filet-poulet', 120], 'un aliment déjà cru ne change pas');
  assert.deepEqual(items[3], ['perso-f1', 50], 'un aliment perso ne change pas');
  // valeurs pour 100 g : cru = cuit × coef ; une portion garde les mêmes macros (kcal d'une quantité cuite = kcal de la quantité crue)
  const riz = r.data.foodEdits['riz-complet'].per100;
  near2(riz.kcal, 130 * 2.6); near2(riz.protein, 3 * 2.6);
  assert.deepEqual(r.data.foodEdits['filet-poulet'].per100, { kcal: 110, protein: 22, carbs: 0, fat: 2, fiber: 0 });
  assert.deepEqual(r.data.foodEdits.oignon, { note: 'x' }, 'une modification sans valeurs ne change pas');
  // retouches
  near2(r.data.day.items[0].tweaks[0][2], 288 / 2.4); assert.deepEqual(r.data.day.items[0].tweaks[1], [2, 'filet-poulet', 90]);
  const pt = r.data.plan.days[0].tweaks;
  near2(pt[0][4], 85 / 0.85); assert.deepEqual(pt[1], ['Dîner', 'perso-m1', 2, 'filet-poulet', 100]);
});

test('format 5 : la migration conserve les macros d\'une portion (quantité convertie × valeurs converties)', () => {
  const per = { kcal: 145, protein: 5.6, carbs: 27, fat: 1, fiber: 4.2 };
  const before = 240 / 100 * per.kcal;
  const out = migrate({ format: 4, data: { meals: [meal('m', 'M', [['pates-completes', 240]])], foodEdits: { 'pates-completes': { per100: per } } } });
  const after = out.meals[0].items[0][1] / 100 * out.foodEdits['pates-completes'].per100.kcal;
  near2(after, before, 0.05);
});

test('format 5 : données de forme inattendue, ou déjà au format courant : rien ne casse, rien n\'est converti deux fois', () => {
  for (const d of [null, undefined, 'x', 3, [], {}, { meals: 'x', foodEdits: 'y', day: 'z', plan: 4 }, { meals: [null, { items: 'x' }, { items: [['pates-completes', 'beaucoup'], 'x', ['pates-completes', -3]] }] }]) {
    assert.doesNotThrow(() => MIGRATIONS[4](d));
  }
  const cur = toFile(user({ meals: [meal('m', 'M', [['pates-completes', 100]])] }));
  assert.deepEqual(fromFile(cur).data.meals[0].items, [['pates-completes', 100]], 'un fichier de format 5 n\'est pas converti');
  assert.deepEqual(MIGRATIONS[4]({ meals: [{ id: 'a', name: 'A', items: [['pates-completes', 'beaucoup'], ['pates-completes', -3]] }] }).meals[0].items, [['pates-completes', 'beaucoup'], ['pates-completes', -3]]);
});

test('format 5 : une sauvegarde de format 0 à 3 passe aussi par la conversion', () => {
  for (const format of [1, 2, 3, 4]) {
    const r = fromFile(JSON.stringify({ app: APP, format, data: { profile: { ...FICTIVE }, meals: [meal('m', 'M', [['riz-complet', 130]])], foods: [], foodEdits: {}, deletedFoods: [], replacements: {} } }));
    near2(r.data.meals[0].items[0][1], 130 / 2.6);
  }
});

test('stockage local : migration unique des données d\'un navigateur déjà utilisé (clé format présente, dataFormat absente)', () => {
  const store = new Map(Object.entries({ format: 1, profile: { ...FICTIVE }, meals: [meal('m', 'M', [['semoule', 270], ['perso-f1', 10]])], foodEdits: { semoule: { per100: { kcal: 128, protein: 4.5, carbs: 25, fat: 0.5, fiber: 1.5 } } }, day: day([{ meal: 'm', base: 1, tweaks: [[0, 'semoule', 297]] }]), plan: null }));
  const kv = { get: (k) => (store.has(k) ? structuredClone(store.get(k)) : undefined), set: (k, v) => store.set(k, v) };
  assert.equal(migrateLocal(kv), 4);
  near2(store.get('meals')[0].items[0][1], 270 / 2.7); assert.deepEqual(store.get('meals')[0].items[1], ['perso-f1', 10]);
  near2(store.get('foodEdits').semoule.per100.kcal, 128 * 2.7);
  near2(store.get('day').items[0].tweaks[0][2], 297 / 2.7);
  assert.equal(store.get('dataFormat'), FORMAT);
  assert.equal(store.has('plan') && store.get('plan') === null, true, 'une valeur nulle reste nulle');
  const once = JSON.stringify([...store]);
  assert.equal(migrateLocal(kv), FORMAT, 'deuxième passage : rien à migrer');
  assert.equal(JSON.stringify([...store]), once, 'idempotent : rien n\'est converti deux fois');
});

test('stockage local : un navigateur neuf n\'a rien à migrer et reçoit le format courant', () => {
  const store = new Map();
  const kv = { get: (k) => (store.has(k) ? store.get(k) : undefined), set: (k, v) => store.set(k, v) };
  assert.equal(migrateLocal(kv), FORMAT);
  assert.deepEqual([...store], [['dataFormat', FORMAT]]);
  assert.ok(STORED_KEYS.includes('plan') && STORED_KEYS.includes('day') && STORED_KEYS.includes('foodEdits'));
});
