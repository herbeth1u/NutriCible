// tests/sync/first-connection.test.mjs — réconciliation de la première connexion (§ 5.5 étapes 3 et 4, § 4.5, cas 1, 2, 27 à 29) : fonction pure, aucun réseau ni store.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fromRecords, toRecords } from '../../src/sync/records.js';
import { createClock } from '../../src/sync/hlc.js';
import { toPartial } from '../../src/sync/first-connection.js';
import { emptyDay } from '../../src/day.js';
import { emptyProfile } from '../../src/calc.js';
import { FICTIVE } from '../helpers.mjs';
import { LOCAL, REMOTE, NOW, rec, tomb, run, stampedAt, isDefaultWord } from './connect-helpers.mjs';

const meal = (id, name) => ({ id, name, category: 'Déjeuner', tags: [], time: 5, notes: '', prep: '', variant: '', items: [['banane', 100]], internal: [] });
const food = (id, name) => ({ id, name, type: 'Autres', state: 'tel quel', unit: 'g', per100: { kcal: 50, protein: 1, carbs: 10, fat: 0, fiber: 1 }, estimated: false });
const userOf = (o = {}) => ({ profile: emptyProfile(), meals: [], foods: [], foodEdits: {}, deletedFoods: [], replacements: {}, week: null, day: emptyDay(), plan: null, ...o });

/** État obtenu en appliquant le résultat d'une réconciliation à l'état local. */
const applied = (user, result) => ({ ...user, ...toPartial(toRecords(user), result.toApply) });

test('§ 4.5 : local 3 repas, 2 aliments, 80 kg (5 s plus récent) ; dépôt 5 repas, 4 aliments, 70 kg → 5 repas, 4 aliments, 70 kg ; 4 récupérés, 1 remplacé', () => {
  const meals = ['m1', 'm2', 'm3', 'm4', 'm5'].map((id) => meal(id, `Repas ${id}`));
  const foods = ['f1', 'f2', 'f3', 'f4'].map((id) => food(id, `Aliment ${id}`));
  const local = userOf({ profile: { ...FICTIVE, weightKg: 80 }, meals: meals.slice(0, 3), foods: foods.slice(0, 2) });
  const remoteUser = userOf({ profile: { ...FICTIVE, weightKg: 70 }, meals, foods });
  const r = run(stampedAt(local, NOW + 5_000, LOCAL), stampedAt(remoteUser, NOW, REMOTE));
  const merged = applied(local, r);
  assert.deepEqual(merged.meals.map((m) => m.id), ['m1', 'm2', 'm3', 'm4', 'm5']);
  assert.deepEqual(merged.foods.map((f) => f.id), ['f1', 'f2', 'f3', 'f4']);
  assert.equal(merged.profile.weightKg, 70, 'le dépôt l\'emporte malgré un horodatage local plus récent');
  assert.deepEqual(r.report, { fetched: 4, sent: 0, replaced: 1, replacedKeys: ['profile'] });
  assert.equal(r.pushNeeded, false, 'rien que le dépôt n\'ait déjà : aucun envoi');
  assert.equal(local.profile.weightKg, 80, 'l\'état local n\'est pas modifié (la copie de sécurité le garde à 80 kg)');
});

test('l\'union ajoute au dépôt les clés seulement locales (envoi nécessaire) et prend les clés seulement distantes', () => {
  const local = stampedAt(userOf({ meals: [meal('m1', 'Local')] }), NOW, LOCAL);
  const remote = stampedAt(userOf({ meals: [meal('m2', 'Distant')] }), NOW - 1_000, REMOTE);
  const r = run(local, remote);
  assert.deepEqual(Object.keys(r.records).filter((k) => k.startsWith('meal/')), ['meal/m1', 'meal/m2']);
  assert.equal(r.records['meal/m1'], local['meal/m1'], 'la clé locale garde son horodatage');
  assert.equal(r.records['meal/m2'], remote['meal/m2']);
  assert.deepEqual(Object.keys(r.toApply), ['meal/m2']);
  assert.equal(r.pushNeeded, true);
  assert.deepEqual(r.report, { fetched: 1, sent: 1, replaced: 0, replacedKeys: [] });
});

test('cas 1 : fichier distant absent → tout le local est envoyé, bilan « 0 récupéré, N envoyés »', () => {
  const local = stampedAt(userOf({ profile: { ...FICTIVE }, meals: [meal('m1', 'A'), meal('m2', 'B')], deletedFoods: ['kiwi'] }), NOW, LOCAL);
  const r = run(local, null);
  assert.deepEqual(r.records, local);
  assert.deepEqual(r.toApply, {});
  assert.equal(r.pushNeeded, true, 'le dépôt est initialisé même sans rien de renseigné');
  assert.deepEqual(r.report, { fetched: 0, sent: 4, replaced: 0, replacedKeys: [] }, 'profil, 2 repas, 1 masquage (la journée vide n\'est rien)');
  assert.equal(run(stampedAt(userOf(), NOW, LOCAL), null).pushNeeded, true);
});

test('cas 2 : nouvel appareil sans données, dépôt rempli → tout est récupéré, rien d\'envoyé ni de remplacé', () => {
  const remoteUser = userOf({ profile: { ...FICTIVE }, meals: [meal('m1', 'A')], week: Array.from({ length: 7 }, () => ({ active: 300, cheat: false })), day: { ...emptyDay(), active: 500 } });
  const r = run(stampedAt(userOf(), NOW + 9_000, LOCAL), stampedAt(remoteUser, NOW, REMOTE));
  assert.deepEqual(r.report, { fetched: 4, sent: 0, replaced: 0, replacedKeys: [] }, 'profil, repas, semaine, journée : des singletons par défaut remplacés ne sont pas des pertes');
  assert.deepEqual(applied(userOf(), r).meals.map((m) => m.id), ['m1']);
  assert.equal(r.pushNeeded, false);
});

test('singletons par défaut (cas 27) : un dépôt vide n\'efface pas un profil, une semaine, une journée ou un planning renseignés', () => {
  const week = Array.from({ length: 7 }, () => ({ active: 300, cheat: true }));
  const plan = { v: 2, seed: 1, month: null, adjust: 1, days: [{ label: 'Lun', active: 0, cheat: false, seed: 1, adjust: 1, meals: [], removed: [] }] };
  const filled = userOf({ profile: { ...FICTIVE }, week, day: { ...emptyDay(), active: 700 }, plan });
  const local = stampedAt(filled, NOW, LOCAL);
  const remote = stampedAt(userOf(), NOW + 60_000, REMOTE); // le dépôt est plus récent, mais ses singletons sont à leur valeur par défaut
  const r = run(local, remote);
  assert.deepEqual(Object.keys(r.toApply), [], 'rien n\'est écrit dans l\'état local');
  for (const key of ['profile', 'week', 'day', 'plan']) {
    assert.deepEqual(r.records[key].v, local[key].v, key);
    assert.ok(r.records[key].t > remote[key].t, `${key} : l'horodatage dépasse celui du dépôt, la valeur locale survit aux cycles suivants`);
  }
  assert.equal(r.pushNeeded, true);
  assert.deepEqual(r.report, { fetched: 0, sent: 4, replaced: 0, replacedKeys: [] });
});

test('singleton : local par défaut et dépôt renseigné → dépôt ; deux valeurs renseignées différentes → dépôt, signalé comme remplacé', () => {
  const week = Array.from({ length: 7 }, () => ({ active: 300, cheat: false }));
  const week2 = Array.from({ length: 7 }, () => ({ active: 900, cheat: false }));
  const a = run(stampedAt(userOf({ week: null }), NOW + 5_000, LOCAL), stampedAt(userOf({ week }), NOW, REMOTE));
  assert.deepEqual(applied(userOf(), a).week, week);
  assert.deepEqual(a.report, { fetched: 1, sent: 0, replaced: 0, replacedKeys: [] });
  const b = run(stampedAt(userOf({ week: week2 }), NOW + 5_000, LOCAL), stampedAt(userOf({ week }), NOW, REMOTE));
  assert.deepEqual(applied(userOf({ week: week2 }), b).week, week);
  assert.deepEqual(b.report, { fetched: 0, sent: 0, replaced: 1, replacedKeys: ['week'] });
  const c = run(stampedAt(userOf({ day: { ...emptyDay(), active: 700 } }), NOW, LOCAL), stampedAt(userOf({ day: { ...emptyDay(), cheat: true } }), NOW, REMOTE));
  assert.equal(applied(userOf(), c).day.cheat, true);
  assert.deepEqual(c.report.replacedKeys, ['day']);
});

test('même clé, valeurs différentes (cas 28) : le dépôt gagne quel que soit l\'horodatage, la valeur locale est signalée', () => {
  const local = stampedAt(userOf({ meals: [meal('m1', 'Nom local')] }), NOW + 9_000, LOCAL);
  const remote = stampedAt(userOf({ meals: [meal('m1', 'Nom du dépôt')] }), NOW, REMOTE);
  const r = run(local, remote);
  assert.equal(r.records['meal/m1'], remote['meal/m1']);
  assert.equal(applied(userOf(), r).meals[0].name, 'Nom du dépôt');
  assert.deepEqual(r.report.replacedKeys, ['meal/m1']);
  assert.equal(r.pushNeeded, false);
});

test('même clé, mêmes valeurs : l\'enregistrement du dépôt est gardé (aucun envoi, aucun compte)', () => {
  const same = userOf({ meals: [meal('m1', 'Même repas')] });
  const remote = stampedAt(same, NOW, REMOTE);
  const r = run(stampedAt(same, NOW + 9_000, LOCAL), remote);
  assert.equal(r.records['meal/m1'], remote['meal/m1'], 'horodatage du dépôt');
  assert.deepEqual(r.report, { fetched: 0, sent: 0, replaced: 0, replacedKeys: [] });
  assert.deepEqual(r.toApply, {});
});

test('cas 29 : clé locale vivante, pierre tombale distante → supprimé, la valeur est signalée (elle est dans la copie de sécurité)', () => {
  const local = stampedAt(userOf({ meals: [meal('m1', 'À supprimer')], deletedFoods: ['kiwi'] }), NOW + 9_000, LOCAL);
  const remote = { ...stampedAt(userOf({ deletedFoods: ['kiwi'] }), NOW, REMOTE), 'meal/m1': tomb(NOW, REMOTE) };
  const r = run(local, remote);
  assert.deepEqual(r.records['meal/m1'], remote['meal/m1']);
  assert.deepEqual(applied(userOf({ meals: [meal('m1', 'À supprimer')] }), r).meals, []);
  assert.deepEqual(r.report.replacedKeys, ['meal/m1']);
  const both = run({ 'meal/m1': tomb(NOW, LOCAL) }, { 'meal/m1': tomb(NOW + 1, REMOTE) });
  assert.deepEqual(both.toApply, {}, 'deux pierres tombales : rien à appliquer');
  assert.equal(both.report.replaced, 0);
});

test('clés de type inconnu : conservées dans le fichier, jamais appliquées ni comptées ; pierre tombale distante sur un singleton : ignorée', () => {
  const local = { profile: rec(NOW, LOCAL, 'a'), 'future/z': rec(NOW, LOCAL, 'local') };
  const remote = { profile: tomb(NOW + 9, REMOTE), 'future/y': rec(NOW, REMOTE, 'y'), 'future/z': rec(NOW, REMOTE, 'distant') };
  const r = run(local, remote, { isDef: isDefaultWord });
  assert.deepEqual(r.records.profile, local.profile, 'un singleton n\'a jamais de pierre tombale');
  assert.deepEqual(r.records['future/y'], remote['future/y']);
  assert.deepEqual(r.records['future/z'], remote['future/z'], 'même clé inconnue : le dépôt gagne comme ailleurs');
  assert.deepEqual(Object.keys(r.toApply), []);
  assert.deepEqual(r.report, { fetched: 0, sent: 1, replaced: 0, replacedKeys: [] }, 'le bilan ne compte que les éléments connus (le profil local est envoyé ; les clés inconnues restent dans le fichier)');
});

test('l\'horodatage d\'un singleton local qui gagne dépasse celui du dépôt, même si l\'horloge locale retarde', () => {
  const clock = createClock({ deviceId: LOCAL, now: () => NOW - 1_000_000 }); // horloge très en retard
  const local = { profile: rec(NOW - 1_000_000, LOCAL, 'rempli') };
  const remote = { profile: rec(NOW + 10_000_000, REMOTE, 'DEFAULT') };
  const r = run(local, remote, { clock, isDef: isDefaultWord });
  assert.deepEqual(r.records.profile.v, 'rempli');
  assert.ok(r.records.profile.t > remote.profile.t);
});

test('toPartial : seuls les champs touchés sont recalculés, une pierre tombale retire l\'élément', () => {
  const user = userOf({ meals: [meal('m1', 'A'), meal('m2', 'B')], foods: [food('f1', 'F')] });
  const part = toPartial(toRecords(user), { 'meal/m1': tomb(NOW, REMOTE), 'meal/m3': rec(NOW, REMOTE, meal('m3', 'C')), 'future/z': rec(NOW, REMOTE, 1) });
  assert.deepEqual(Object.keys(part), ['meals']);
  assert.deepEqual(part.meals.map((m) => m.id), ['m2', 'm3']);
  assert.deepEqual(fromRecords(toRecords(user)).meals.map((m) => m.id), ['m1', 'm2'], 'la projection d\'origine n\'est pas modifiée');
});
