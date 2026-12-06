// tests/sync/records.test.mjs — projection état ↔ enregistrements (§ 3.2, § 4.2, § 4.6), clés, JSON canonique, empreinte ; invariant 5.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeUser } from '../../src/store/format/sanitize.js';
import { canonical, fingerprint, fromRecords, isDeletable, kindOf, toRecords } from '../../src/sync/records.js';
import { richUser, fictiveUser, SIZES } from './fixtures.mjs';

const byId = (list) => [...list].sort((a, b) => (a.id < b.id ? -1 : 1));
/** `u` dans l'ordre défini au § 3.2 : repas et aliments triés par identifiant, aliments masqués par ordre alphabétique. */
const ordered = (u) => ({ ...u, meals: byId(u.meals), foods: byId(u.foods), deletedFoods: [...u.deletedFoods].sort() });
const roundTrip = (u) => sanitizeUser(fromRecords(toRecords(u)));

test('invariant 5 : sanitizeUser(fromRecords(toRecords(u))) redonne u, à l\'ordre près, pour les quatre profils du § 4.2', () => {
  for (const { meals, foods, records } of SIZES) {
    const u = fictiveUser(meals, foods);
    assert.equal(toRecords(u).size, records, `${meals} repas, ${foods} aliments : nombre d'enregistrements`);
    assert.deepEqual(roundTrip(u), ordered(u));
  }
});

test('invariant 5 : état riche (modifications, remplacements, semaine, journée, planning) et état vide', () => {
  const u = richUser();
  for (const key of ['week', 'day', 'plan']) assert.notEqual(u[key], null, `${key} renseigné dans la fixture`);
  assert.deepEqual(roundTrip(u), ordered(u));
  const empty = sanitizeUser({});
  assert.deepEqual(roundTrip(empty), empty);
  assert.equal(toRecords(empty).size, 4);
});

test('l\'ordre d\'insertion n\'est pas conservé : repas et aliments reviennent triés par identifiant, aliments masqués par ordre alphabétique', () => {
  const u = fictiveUser(6, 4);
  const shuffled = { ...u, meals: [...u.meals].reverse(), foods: [...u.foods].reverse(), deletedFoods: [...u.deletedFoods].reverse() };
  const back = fromRecords(toRecords(shuffled));
  assert.deepEqual(back.meals.map((m) => m.id), u.meals.map((m) => m.id).sort());
  assert.deepEqual(back.foods.map((f) => f.id), u.foods.map((f) => f.id).sort());
  assert.deepEqual(back.deletedFoods, [...u.deletedFoods].sort());
});

test('identifiants avec « / », espaces, accents, « % » : clés encodées, un seul séparateur, aller-retour exact', () => {
  const ids = ['a/b', 'repas du soir', 'crème brûlée', '100%', 'x?y#z', 'a/b/c', '😀'];
  const base = sanitizeUser({});
  const u = { ...base, meals: ids.map((id) => ({ id, name: `Nom ${id}`, category: '', tags: [], time: null, notes: '', prep: '', variant: '', items: [], internal: [] })), deletedFoods: [...ids], replacements: { 'a/b': { 'crème brûlée': '100%', 'x?y#z': 'repas du soir' } } };
  const keys = [...toRecords(u).keys()];
  assert.ok(keys.includes('meal/a%2Fb') && keys.includes('del/cr%C3%A8me%20br%C3%BBl%C3%A9e') && keys.includes('repl/a%2Fb/cr%C3%A8me%20br%C3%BBl%C3%A9e'));
  for (const key of keys) { assert.notEqual(kindOf(key), null, key); assert.equal(key.split('/').length, kindOf(key) === 'repl' ? 3 : kindOf(key) === 'meal' || kindOf(key) === 'del' ? 2 : 1, key); }
  assert.deepEqual(fromRecords(toRecords(u)).replacements, u.replacements);
  assert.deepEqual(fromRecords(toRecords(u)).meals.map((m) => m.id), [...ids].sort());
  assert.deepEqual(fromRecords(toRecords(u)).deletedFoods, [...ids].sort());
});

test('singletons : toujours présents, valeur null admise, jamais à suppression', () => {
  const records = toRecords(sanitizeUser({}));
  for (const key of ['profile', 'week', 'day', 'plan']) assert.ok(records.has(key), key);
  assert.equal(records.get('week'), null);
  assert.equal(records.get('plan'), null);
  for (const key of ['profile', 'week', 'day', 'plan']) assert.equal(isDeletable(key), false, key);
  for (const key of ['meal/x', 'food/x', 'edit/x', 'del/x', 'repl/x/y']) assert.equal(isDeletable(key), true, key);
  const back = fromRecords(new Map([['week', null], ['day', null]]));
  assert.deepEqual([back.profile, back.week, back.day, back.plan], [null, null, null, null], 'singleton absent : null');
});

test('toRecords est déterministe : mêmes entrées, mêmes clés dans le même ordre, mêmes valeurs', () => {
  const u = richUser();
  const first = [...toRecords(u)];
  assert.deepEqual([...toRecords(structuredClone(u))], first);
  assert.deepEqual([...toRecords(u)], first);
});

test('kindOf : types connus, types inconnus et clés mal formées donnent null', () => {
  const known = { profile: 'profile', week: 'week', day: 'day', plan: 'plan', 'meal/a': 'meal', 'food/a': 'food', 'edit/a': 'edit', 'del/a': 'del', 'repl/a/b': 'repl', 'meal/a%2Fb': 'meal' };
  for (const [key, kind] of Object.entries(known)) assert.equal(kindOf(key), kind, key);
  for (const bad of ['', 'future/x', 'meal', 'meal/', 'meal/a/b', 'repl/a', 'repl/a/', 'repl//b', 'repl/a/b/c', 'profile/x', 'meal/%E0%A4%A', '__proto__', 'constructor', 'toString', 'del', 'Meal/a', undefined, null, 3]) {
    assert.equal(kindOf(bad), null, String(bad));
    assert.equal(isDeletable(bad), false, String(bad));
  }
});

test('fromRecords ignore les types inconnus, copie les valeurs et ne se laisse pas piéger par un identifiant « __proto__ »', () => {
  const edit = { name: 'Nouveau nom' };
  const map = new Map([['future/z', { x: 1 }], ['meal/', 1], ['edit/__proto__', edit], ['repl/__proto__/__proto__', 'ok'], ['del/b', true], ['del/a', true], ['del/c', 'non'], ['profile', { sex: 'M' }]]);
  const u = fromRecords(map);
  assert.deepEqual(Object.keys(u.foodEdits), ['__proto__']);
  assert.deepEqual(u.foodEdits.__proto__, edit);
  assert.notEqual(u.foodEdits.__proto__, edit, 'copie, pas alias');
  assert.deepEqual(Object.keys(u.replacements), ['__proto__']);
  assert.deepEqual(Object.keys(u.replacements.__proto__), ['__proto__']);
  assert.deepEqual(u.deletedFoods, ['a', 'b'], 'seule la valeur true masque un aliment');
  assert.equal(Object.getPrototypeOf(u.foodEdits), Object.prototype);
  assert.deepEqual(u.profile, { sex: 'M' });
  assert.equal({}.name, undefined, 'aucune pollution du prototype');
});

test('canonical : clés triées à tous les niveaux, tableaux dans l\'ordre, indépendant de l\'ordre d\'insertion', () => {
  assert.equal(canonical({ b: 1, a: { d: [3, { z: 1, y: null }], c: 'x' } }), '{"a":{"c":"x","d":[3,{"y":null,"z":1}]},"b":1}');
  assert.equal(canonical({ a: 1, b: 2 }), canonical({ b: 2, a: 1 }));
  assert.notEqual(canonical([1, 2]), canonical([2, 1]));
  assert.equal(canonical({ a: undefined, b: 1 }), '{"b":1}');
  assert.equal(canonical([undefined, 1]), '[null,1]');
  assert.equal(canonical({ 10: 'a', 9: 'b', a: 'c' }), '{"10":"a","9":"b","a":"c"}', 'ordre des chaînes, pas des entiers');
  for (const v of [null, true, 0, -0, 'a"b', 12.5]) assert.equal(canonical(v), JSON.stringify(v));
});

test('fingerprint : cyrb53 en base 36 du JSON canonique, stable ; undefined distinct de null ; sensible à la moindre différence', () => {
  assert.equal(fingerprint({ a: 1, b: [1, 2] }), fingerprint({ b: [1, 2], a: 1 }));
  assert.notEqual(fingerprint(undefined), fingerprint(null));
  assert.notEqual(fingerprint({ a: 1 }), fingerprint({ a: 2 }));
  assert.notEqual(fingerprint([1, 2]), fingerprint([2, 1]));
  assert.notEqual(fingerprint(''), fingerprint(null));
  // Valeurs figées : les empreintes sont enregistrées dans `meta` (stockage du navigateur), elles ne doivent jamais changer d'une version à l'autre.
  assert.equal(fingerprint('a'), '203h93a1w93');
  assert.match(fingerprint(null), /^[0-9a-z]{1,11}$/);
  const seen = new Set(Array.from({ length: 5000 }, (_, i) => fingerprint({ id: `repas-${i}`, n: i })));
  assert.equal(seen.size, 5000, 'aucune collision sur 5 000 valeurs');
});
