// tests/sync/store-restore.test.mjs — restauration d'une version dans le store : une modification locale ordinaire (invariants 1, 2 et 8), annulation du planning, cas sans différence.
// Le store est importé avec un stockage factice et un fournisseur en mémoire ; minuteurs simulés, aucun réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mealDef } from './store-harness.mjs';
import { nextTick } from '../../src/vue.js';
import { FICTIVE } from '../helpers.mjs';
import { DATA_FORMAT } from './engine-helpers.mjs';
import { live, t } from './helpers.mjs';
import { addVersion, ALL, ops, start } from './store-history-helpers.mjs';
import { parse } from '../../src/sync/file.js';
import { diffRecords, parseCommitMessage } from '../../src/sync/history.js';
import { categoryOf, recordsOfUser } from '../../src/sync/restore.js';
import { createPort } from '../../src/store/sync.js';
import { plain } from '../../src/store/state.js';

const FOOD = { name: 'Aliment test', type: 'Légumes', state: 'tel quel', unit: 'g', per100: { kcal: 30, protein: 1, carbs: 5, fat: 0.2, fiber: 2 } };
const recordsOf = (provider, version = null) => parse((version === null ? provider.remote() : provider.versions[version]).text, { dataFormat: DATA_FORMAT }).records;
/** Range les repas perso hors de l'ordre des identifiants (la projection les rend triés : l'ordre d'un état local ne l'est pas). */
const unsort = (S) => { if (S.state.user.meals.every((m, i, all) => i === 0 || all[i - 1].id < m.id)) S.state.user.meals.reverse(); };

test('restaurer meals : le repas supprimé revient ; aucun envoi pendant la restauration (I1), une modification ordinaire horodatée par cet appareil (I2)', async () => {
  const { S, provider, box, change, entries } = await start();
  await change(() => S.saveMeal(mealDef(S, 'Repas A')));
  await change(() => S.saveMeal(mealDef(S, 'Repas B')));
  const both = (await entries())[0];
  const idA = S.state.user.meals.find((m) => m.name === 'Repas A').id;
  await change(() => S.deleteMeal(idA));
  assert.deepEqual(S.state.user.meals.map((m) => m.name), ['Repas B']);
  const [pushes, notified] = [ops(provider, 'push'), box.notify];
  const res = await S.restoreVersion(both.id, ['meals']);
  assert.deepEqual(res, { ok: true, restored: ['meals'], changed: 1 });
  assert.equal(ops(provider, 'push'), pushes, 'la restauration n\'écrit rien : l\'envoi suit par le cycle normal');
  assert.deepEqual(S.state.user.meals.map((m) => m.name).sort(), ['Repas A', 'Repas B']);
  assert.equal(S.state.ui.toast, 'Restauré : Repas perso.');
  await nextTick();
  assert.equal(box.notify, notified + 1, 'l\'observateur voit un changement ordinaire');
  await change(() => {});
  assert.equal(ops(provider, 'push'), pushes + 1, 'un commit de plus, jamais de retour en arrière');
  assert.equal(parseCommitMessage(provider.messages.at(-1)).subject, 'Repas perso ajouté : Repas A');
  const key = `meal/${encodeURIComponent(idA)}`;
  const [restored, old] = [recordsOf(provider)[key], recordsOf(provider, provider.versions.findIndex((v) => v.id === both.id))[key]];
  assert.ok(restored.t > old.t && restored.t.endsWith(`.${S.state.sync.deviceId}`), 'horodatage neuf de cet appareil, jamais celui de la version');
  S.stopSync();
});

test('restaurer plan seul : le planning revient, profil, repas et semaine type inchangés (I8, même hors ordre d\'identifiants), l\'ancien planning dans « Annuler »', async () => {
  const { S, change, entries } = await start();
  await change(() => { S.saveProfile({ ...FICTIVE }); S.saveMeal(mealDef(S, 'Repas A')); S.saveMeal(mealDef(S, 'Repas B')); S.saveMeal(mealDef(S, 'Repas C')); S.setWeekDay(1, { active: 700 }); });
  await change(() => assert.equal(S.generatePlan(), true));
  const [first] = await entries();
  const planThen = plain(S.state.plan);
  await change(() => { unsort(S); assert.equal(S.generatePlan(), true); });
  const planNow = plain(S.state.plan);
  assert.notDeepEqual(planNow, planThen);
  const [profile, meals, week] = [plain(S.state.user.profile), plain(S.state.user.meals), plain(S.state.user.week)];
  assert.notDeepEqual(meals.map((m) => m.id), [...meals.map((m) => m.id)].sort(), 'les repas ne sont pas rangés par identifiant');
  const res = await S.restoreVersion(first.id, ['plan']);
  assert.deepEqual(res, { ok: true, restored: ['plan'], changed: 1 });
  assert.deepEqual(plain(S.state.plan), planThen);
  assert.deepEqual([plain(S.state.user.profile), plain(S.state.user.meals), plain(S.state.user.week)], [profile, meals, week]);
  assert.deepEqual(plain(S.state.planUndo), { plan: planNow, label: 'restauration du planning' });
  assert.equal(S.undoPlan(), true, '« Annuler » annule la restauration du planning');
  assert.deepEqual(plain(S.state.plan), planNow);
  S.stopSync();
});

test('version sans semaine (plan null) : le planning devient null, l\'ancien reste dans « Annuler »', async () => {
  const { S, provider, change } = await start();
  await change(() => { S.saveProfile({ ...FICTIVE }); assert.equal(S.generatePlan(), true); });
  const planNow = plain(S.state.plan);
  const id = addVersion(provider, { plan: live(t(4_000_000_000_000, 0, 'bbbbbbbb'), null) });
  const res = await S.restoreVersion(id, ['plan']);
  assert.deepEqual(res, { ok: true, restored: ['plan'], changed: 1 });
  assert.equal(S.state.plan, null);
  assert.deepEqual(plain(S.state.planUndo), { plan: planNow, label: 'restauration du planning' });
  S.stopSync();
});

test('restaurer sans différence : changed 0, aucun envoi, toast « Rien à restaurer »', async () => {
  const { S, provider, change, entries } = await start();
  await change(() => { S.saveMeal(mealDef(S, 'Repas A')); S.saveProfile({ ...FICTIVE }); });
  const [latest] = await entries();
  const pushes = ops(provider, 'push');
  for (const ids of [ALL, ['meals'], []]) {
    S.state.ui.toast = '';
    assert.deepEqual(await S.restoreVersion(latest.id, ids), { ok: true, restored: [], changed: 0 });
    assert.equal(S.state.ui.toast, 'Rien à restaurer : l\'état actuel est déjà identique.');
  }
  await change(() => {});
  assert.equal(ops(provider, 'push'), pushes);
  assert.equal(S.state.planUndo, null);
  S.stopSync();
});

test('catégorie inconnue → invalid, aucune lecture, rien ne bouge', async () => {
  const { S, provider, change, entries } = await start();
  await change(() => S.saveMeal(mealDef(S, 'Repas A')));
  const [latest] = await entries();
  const state = JSON.stringify(plain(S.state.user));
  for (const ids of [['plans'], ['meals', 'inconnue'], ['__proto__'], [null]]) {
    const res = await S.restoreVersion(latest.id, ids);
    assert.deepEqual([res.ok, res.kind], [false, 'invalid'], JSON.stringify(ids));
  }
  assert.equal(ops(provider, 'readVersion'), 0);
  assert.equal(JSON.stringify(plain(S.state.user)), state);
  S.stopSync();
});

test('invariant 8 : restaurer une catégorie ne modifie aucune clé des autres, pour chacune des sept', async () => {
  const { S, change, entries } = await start();
  const recueilFood = () => S.foods.value.find((f) => f.origin !== 'perso');
  await change(() => {
    S.saveProfile({ ...FICTIVE }); S.saveMeal(mealDef(S, 'Repas A')); S.addFood(FOOD); S.setWeekDay(1, { active: 700 });
    S.updateFood(recueilFood().id, { name: 'Nom du recueil' }); S.addToDay(S.state.user.meals[0].id); assert.equal(S.generatePlan(), true);
  });
  const [reference] = await entries();
  await change(() => {
    S.saveProfile({ ...FICTIVE, age: 41 }); S.saveMeal(mealDef(S, 'Repas Z')); S.addFood({ ...FOOD, name: 'Autre aliment' }); S.setWeekDay(1, { active: 1100 });
    S.deleteFood(S.foods.value.filter((f) => f.origin !== 'perso')[3].id); S.clearDay(); assert.equal(S.generatePlan(), true);
  });
  for (const category of ALL) {
    const before = recordsOfUser(createPort().snapshot());
    const res = await S.restoreVersion(reference.id, [category]);
    assert.equal(res.ok, true, category);
    const moved = diffRecords(before, recordsOfUser(createPort().snapshot())).map((c) => c.key);
    assert.ok(moved.length > 0, `${category} : la restauration a un effet`);
    assert.deepEqual([...new Set(moved.map(categoryOf))], [category], `${category} : seules ses clés bougent (${moved.join(', ')})`);
  }
  assert.deepEqual([S.state.user.profile.age, S.state.user.meals.map((m) => m.name), S.state.user.foods.map((f) => f.name), S.state.day.items.length], [FICTIVE.age, ['Repas A'], ['Aliment test'], 1], 'toutes les catégories sont revenues à la version');
  S.stopSync();
});
