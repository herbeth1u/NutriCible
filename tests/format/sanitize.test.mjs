import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyUser, sanitizeUser } from '../../src/store/format/sanitize.js';
import { APP, fromFile } from './files.mjs';
import { food, meal, user, day, WEEK, plan, current } from './fixtures.mjs';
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
  const r = fromFile(JSON.stringify({ app: APP, format: 2, data: { profile: { ...FICTIVE }, meals: [], foods: [], foodEdits: {}, deletedFoods: [], replacements: {}, day: null, plan: old } }));
  assert.equal(r.ok, true);
  assert.equal(r.data.plan.adjust, 1);
  assert.deepEqual(r.data.plan.days[0].removed, []);
});

test('lot D : « removed » invalide ou absent d\'un planning de sauvegarde est écarté', () => {
  const p = sanitizeUser({ plan: { days: [{ label: 'Lundi', active: 375, cheat: false, meals: [], removed: [['Dîner', 'a'], ['Dîner'], 3, null, [1, 'b']] }, { label: 'Mardi', active: 0, cheat: false, meals: [], removed: 'non' }] } }).plan;
  assert.deepEqual(p.days[0].removed, [['Dîner', 'a']]);
  assert.deepEqual(p.days[1].removed, []);
});

// Relecture sans perte (reprise de la relecture d'un fichier supprimé au lot 7 : la lecture des données ne dépend plus d'un fichier).
test('relecture : un aliment perso ⇄ à l\'état de référence « surgelé » garde coef et pesée', () => {
  const frozen = { ...food('perso-surgele', 'Mon surgelé'), state: 'surgelé', coef: 0.8, weigh: 'cru' };
  const noWeigh = { ...food('perso-surgele-2', 'Mon surgelé 2'), state: 'surgelé', coef: 0.75 };
  const r = sanitizeUser(JSON.parse(JSON.stringify(user({ foods: [frozen, noWeigh] }))));
  assert.deepEqual(r.foods[0], frozen);
  assert.equal(r.foods[1].coef, 0.75);
  assert.equal(r.foods[1].weigh, 'cru', 'pesée par défaut : le côté cru de l\'état surgelé');
});

test('relecture : retouches mal formées écartées (planning et « Ma journée »), les valides gardées', () => {
  const tweaked = plan({ days: [{ label: 'Lundi', active: 375, cheat: false, seed: 7, adjust: 1, meals: [['Dîner', 'perso-m1']], removed: [], tweaks: [['Dîner', 'perso-m1', 0, 'perso-f1', 120.5]] }] });
  const dirty = JSON.parse(JSON.stringify(tweaked));
  dirty.days[0].tweaks.push(['Dîner', 'perso-m1', 0, 'x', 5], ['Dîner', 'perso-m1', -1, 'x', 5], 'x', ['Dîner', 'repas-absent', 0, 'x', 5]);
  const r = sanitizeUser({ ...emptyUser(), day: { ...day(), items: [{ meal: 'a', base: 1, tweaks: [[0, 'x', 5], [0, 'x', 6], [-1, 'x', 5], [1, '', 5], [2, 'y', 'z'], [3, 'y', 20000]] }] }, plan: dirty });
  assert.deepEqual(r.plan.days[0].tweaks, tweaked.days[0].tweaks, 'doublon de ligne, ligne négative et repas absent écartés');
  assert.deepEqual(r.day.items[0].tweaks, [[0, 'x', 5]]);
});

test('relecture : le mois du planning est conservé ; un planning de format 6 sans `month` est lu avec month: null, un mois invalide est écarté', () => {
  assert.deepEqual(sanitizeUser(JSON.parse(JSON.stringify(user({ plan: plan({ month: 7 }) })))).plan, current(plan({ month: 7 })));
  const v6 = { app: APP, format: 6, data: { ...emptyUser(), profile: { ...FICTIVE }, plan: plan() } };
  assert.ok(!('month' in v6.data.plan));
  assert.equal(fromFile(JSON.stringify(v6)).data.plan.month, null);
  const bad = fromFile(JSON.stringify({ ...v6, data: { ...v6.data, plan: plan({ month: 13 }) } }));
  assert.equal(bad.data.plan.month, null, 'mois invalide écarté sans rejeter le planning');
});
