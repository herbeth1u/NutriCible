// tests/sync/restore.test.mjs — catégories de restauration, aperçu et restauration par clés ; invariant 8.
import test from 'node:test';
import assert from 'node:assert/strict';
import { describe } from '../../src/sync/history.js';
import { fromRecords, toRecords } from '../../src/sync/records.js';
import { CATEGORIES, categoryOf, diffCategories, recordsOfUser, restoreKeys } from '../../src/sync/restore.js';
import { fictiveUser, richUser } from './fixtures.mjs';

const ALL = CATEGORIES.map((c) => c.id);
/** Enregistrements d'une version : chaque clé vivante de `user`, plus les pierres tombales demandées. */
const versionOf = (user, dead = []) => ({
  ...Object.fromEntries([...toRecords(user)].map(([key, v]) => [key, { t: 'v1', v }])),
  ...Object.fromEntries(dead.map((key) => [key, { t: 'v1', x: 1 }])),
});
/** Sous-ensemble des enregistrements d'un état utilisateur appartenant aux catégories `ids`. */
const keysOf = (user, ids) => Object.fromEntries([...toRecords(user)].filter(([key]) => ids.includes(categoryOf(key))));
/** Un autre état : tout diffère de `richUser()` dans chaque catégorie. */
function otherUser() {
  const u = richUser();
  return {
    ...u,
    profile: { ...u.profile, age: 47 },
    meals: [{ ...u.meals[0], name: 'Autre repas' }, { ...u.meals[0], id: 'repas-nouveau', name: 'Repas nouveau' }],
    foods: [],
    foodEdits: {},
    deletedFoods: ['aliment-recueil-77'],
    replacements: { 'repas-recueil-05': { 'aliment-recueil-04': 'aliment-recueil-05' } },
    week: null,
    day: { active: 100, cheat: true, global: 1, items: [] },
    plan: { ...u.plan, seed: 99 },
  };
}

test('CATEGORIES : tableau figé, sept catégories dans l\'ordre du Socle', () => {
  assert.deepEqual(ALL, ['plan', 'week', 'day', 'profile', 'meals', 'foods', 'recueil']);
  assert.deepEqual(CATEGORIES.map((c) => c.label), ['Planning de la semaine', 'Semaine type', '« Ma journée »', 'Profil', 'Repas perso', 'Aliments perso', 'Modifications du recueil']);
  assert.ok(Object.isFrozen(CATEGORIES) && CATEGORIES.every((c) => Object.isFrozen(c)));
  assert.throws(() => { 'use strict'; CATEGORIES.push({ id: 'x', label: 'x' }); }, TypeError);
});

test('categoryOf : chaque type de clé, null pour un type inconnu ou une clé mal formée', () => {
  const expected = { plan: 'plan', week: 'week', day: 'day', profile: 'profile', 'meal/a': 'meals', 'food/a': 'foods', 'edit/a': 'recueil', 'del/a': 'recueil', 'repl/r/a': 'recueil' };
  for (const [key, id] of Object.entries(expected)) assert.equal(categoryOf(key), id, key);
  for (const key of ['inconnu/a', 'repl/a', 'meal', 'meal/a/b', 'meal/%E0%A4%A', '', undefined]) assert.equal(categoryOf(key), null, String(key));
});

test('recordsOfUser : une valeur vivante par clé de la projection', () => {
  const u = richUser();
  const records = recordsOfUser(u);
  assert.deepEqual(Object.keys(records).sort(), [...toRecords(u).keys()].sort());
  for (const [key, v] of toRecords(u)) assert.deepEqual(records[key], { v });
});

test('restoreKeys : sans catégorie, l\'état est inchangé ; une catégorie inconnue lève RangeError', () => {
  const u = fromRecords(toRecords(richUser()));
  assert.deepEqual(restoreKeys(u, versionOf(otherUser()), []), u);
  assert.deepEqual(restoreKeys(u, versionOf(otherUser()), undefined), u);
  assert.throws(() => restoreKeys(u, versionOf(otherUser()), ['plan', 'nimporte']), RangeError);
  assert.throws(() => restoreKeys(u, versionOf(otherUser()), ['__proto__']), RangeError);
});

test('restoreKeys : singletons à la valeur de la version, même null ; inchangés si la clé n\'y est pas vivante', () => {
  const u = richUser();
  const version = versionOf({ ...u, plan: null, week: null, profile: { ...u.profile, age: 47 } });
  const out = restoreKeys(u, version, ['plan', 'week', 'profile']);
  assert.equal(out.plan, null);
  assert.equal(out.week, null);
  assert.equal(out.profile.age, 47);
  const partial = { week: { t: 'v1', v: null }, 'meal/x': { t: 'v1', v: { id: 'x', name: 'X' } } };
  const kept = restoreKeys(u, partial, ['plan', 'week', 'day', 'profile']);
  assert.deepEqual(kept.plan, u.plan);
  assert.equal(kept.week, null);
  assert.deepEqual(kept.day, u.day);
  assert.deepEqual(kept.profile, u.profile);
  assert.deepEqual(restoreKeys(u, { plan: { t: 'v1', x: 1 } }, ['plan']).plan, u.plan);
});

test('restoreKeys : une clé à suppression est écrite si vivante dans la version, supprimée si absente ou en pierre tombale', () => {
  const u = richUser();
  const other = otherUser();
  const dead = [`meal/${u.meals[1].id}`, 'edit/aliment-recueil-01'];
  const out = restoreKeys(u, versionOf(other, dead), ['meals', 'foods', 'recueil']);
  assert.deepEqual(out.meals.map((m) => m.id).sort(), ['repas-nouveau', u.meals[0].id].sort());
  assert.equal(out.meals.find((m) => m.id === u.meals[0].id).name, 'Autre repas');
  assert.deepEqual(out.foods, []);
  assert.deepEqual(out.foodEdits, {});
  assert.deepEqual(out.deletedFoods, ['aliment-recueil-77']);
  assert.deepEqual(out.replacements, other.replacements);
  const [first, second] = u.meals;
  const tomb = restoreKeys(u, { [`meal/${first.id}`]: { t: 'v1', x: 1 }, [`meal/${second.id}`]: { t: 'v1', v: second } }, ['meals']);
  assert.deepEqual(tomb.meals.map((m) => m.id), [second.id]);
  assert.deepEqual(restoreKeys(u, {}, ['meals']).meals, []);
});

test('invariant 8 : restaurer une catégorie ne modifie aucune clé des autres catégories', () => {
  const u = richUser();
  const version = versionOf(otherUser());
  for (const id of ALL) {
    const out = restoreKeys(u, version, [id]);
    const others = ALL.filter((x) => x !== id);
    assert.deepEqual(keysOf(out, others), keysOf(u, others), `catégorie ${id}`);
    assert.notDeepEqual(keysOf(out, [id]), keysOf(u, [id]), `catégorie ${id} : doit changer`);
    assert.deepEqual(keysOf(out, [id]), Object.fromEntries(Object.entries(versionOf(otherUser())).filter(([k]) => categoryOf(k) === id).map(([k, r]) => [k, r.v])), `catégorie ${id} : valeurs de la version`);
  }
});

test('invariant 8 : les remplacements du recueil seuls ne font pas bouger les repas perso', () => {
  const u = richUser();
  const out = restoreKeys(u, { 'repl/repas-recueil-01/aliment-recueil-03': { t: 'v1', v: 'aliment-recueil-09' } }, ['recueil']);
  assert.deepEqual(out.replacements, { 'repas-recueil-01': { 'aliment-recueil-03': 'aliment-recueil-09' } });
  assert.deepEqual(out.deletedFoods, []);
  assert.deepEqual(out.foodEdits, {});
  assert.deepEqual(keysOf(out, ['meals', 'foods']), keysOf(u, ['meals', 'foods']));
});

test('restoreKeys : toutes les catégories redonnent la version, sans partager d\'objet avec elle ni modifier ses entrées', () => {
  const u = richUser();
  const other = otherUser();
  const version = versionOf(other);
  const before = structuredClone([u, version]);
  const out = restoreKeys(u, version, ALL);
  assert.deepEqual([...toRecords(out)].sort(), [...toRecords(fromRecords(toRecords(other)))].sort());
  assert.deepEqual([u, version], before);
  out.day.active = 12345;
  out.plan.days[0].active = 12345;
  assert.deepEqual(version, before[1]);
});

test('restoreKeys : une clé de type inconnu dans la version n\'est jamais restaurée', () => {
  const u = richUser();
  const out = restoreKeys(u, { 'futur/1': { t: 'v1', v: { a: 1 } }, 'meal/%E0%A4%A': { t: 'v1', v: { id: 'x' } } }, ALL);
  assert.deepEqual(toRecords(out).size, toRecords(u).size - [...toRecords(u).keys()].filter((k) => k.startsWith('meal/') || k.startsWith('food/') || k.startsWith('edit/') || k.startsWith('del/') || k.startsWith('repl/')).length);
  assert.ok(![...toRecords(out).keys()].some((k) => k.startsWith('futur/')));
});

test('diffCategories : une entrée par catégorie, vide quand rien ne change', () => {
  const u = fromRecords(toRecords(richUser()));
  const same = diffCategories(u, versionOf(u));
  assert.deepEqual(same.map((c) => c.id), ALL);
  assert.deepEqual(same.map((c) => c.label), CATEGORIES.map((c) => c.label));
  for (const c of same) assert.deepEqual({ differs: c.differs, count: c.count, lines: c.lines }, { differs: false, count: 0, lines: [] }, c.id);
});

test('diffCategories : libellés et comptes de ce que changerait chaque restauration', () => {
  const u = richUser();
  const byId = Object.fromEntries(diffCategories(u, versionOf(otherUser())).map((c) => [c.id, c]));
  assert.ok(ALL.every((id) => byId[id].differs));
  assert.deepEqual(byId.plan.lines, [{ key: 'plan', text: 'Planificateur : nouvelle semaine générée' }]);
  assert.deepEqual(byId.week.lines, [{ key: 'week', text: 'Semaine type modifiée' }]);
  assert.deepEqual(byId.day.lines, [{ key: 'day', text: '« Ma journée » modifiée' }]);
  assert.deepEqual(byId.profile.lines, [{ key: 'profile', text: 'Profil modifié' }]);
  assert.equal(byId.meals.count, 3);
  assert.deepEqual(byId.meals.lines.map((l) => l.text).sort(), ['Repas perso ajouté : Repas nouveau', `Repas perso modifié : Autre repas`, `Repas perso supprimé : ${u.meals[1].name}`].sort());
  assert.equal(byId.foods.count, 2);
  assert.ok(byId.foods.lines.every((l) => l.text.startsWith('Aliment perso supprimé : ')));
  assert.ok(byId.recueil.count >= 4);
});

test('diffCategories : même résultat que restoreKeys (appliquer une catégorie puis comparer ne laisse plus rien)', () => {
  const u = richUser();
  const version = versionOf(otherUser());
  for (const { id } of diffCategories(u, version)) {
    const after = restoreKeys(u, version, [id]);
    const left = diffCategories(after, version).find((c) => c.id === id);
    assert.deepEqual({ differs: left.differs, count: left.count }, { differs: false, count: 0 }, id);
    const expected = describe(recordsOfUser(u), recordsOfUser(after)).filter((l) => categoryOf(l.key) === id);
    assert.deepEqual(diffCategories(u, version).find((c) => c.id === id).lines, expected, id);
  }
});

test('diffCategories : count compte les clés distinctes (plusieurs lignes du planning = une clé) ; une version vide ne supprime que les clés à suppression', () => {
  const u = richUser();
  const plan = diffCategories(u, versionOf({ ...u, plan: { ...u.plan, adjust: 1.2, days: u.plan.days.map((d, i) => (i < 2 ? { ...d, cheat: !d.cheat } : d)) } })).find((c) => c.id === 'plan');
  assert.equal(plan.lines.length, 3);
  assert.equal(plan.count, 1);
  const empty = diffCategories(u, {});
  assert.deepEqual(empty.filter((c) => c.differs).map((c) => c.id), ['meals', 'foods', 'recueil']);
  assert.ok(diffCategories(fictiveUser(3, 2), {}).every((c) => (c.differs ? ['meals', 'foods', 'recueil'].includes(c.id) : true)));
});
