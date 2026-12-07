// tests/sync/history.test.mjs — historique : différences, libellés, message de commit parlant, lecture d'un message ; invariants 3, 8 et 10.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MESSAGE_MAX_LINES, SUBJECT_MAX } from '../../src/sync/config.js';
import { commitMessage, describe, diffRecords, parseCommitMessage, planChange } from '../../src/sync/history.js';
import { toRecords } from '../../src/sync/records.js';
import { richUser } from './fixtures.mjs';

const live = (v, t = 'a') => ({ t, v });
const dead = (t = 'a') => ({ t, x: 1 });
const day = (label, over = {}) => ({ label, active: 400, cheat: false, seed: 1, adjust: 1, meals: [['dejeuner', 'm1']], removed: [], ...over });
const LABELS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const plan = (over = {}, dayOver = {}) => ({ seed: 5, month: 3, adjust: 1, days: LABELS.map((l, i) => day(l, { seed: i + 1, ...(dayOver[i] ?? {}) })), ...over });
const texts = (prev, next) => describe(prev, next).map((l) => l.text);

test('diffRecords : add, edit, del triés par clé ; les horodatages sont ignorés ; deux valeurs vivantes se comparent par empreinte', () => {
  const prev = { b: live({ x: 1, y: 2 }, 't1'), a: live(1), c: live(3), z: dead() };
  const next = { b: live({ y: 2, x: 1 }, 't9'), a: live(2), d: live(4), z: live(5) };
  assert.deepEqual(diffRecords(prev, next), [{ key: 'a', op: 'edit' }, { key: 'c', op: 'del' }, { key: 'd', op: 'add' }, { key: 'z', op: 'add' }]);
});

test('diffRecords : une valeur null des deux côtés ou une pierre tombale des deux côtés ne change rien ; vivante puis pierre tombale = del, et inversement = add', () => {
  assert.deepEqual(diffRecords({ plan: live(null) }, { plan: live(null, 'b') }), []);
  assert.deepEqual(diffRecords({ 'meal/a': dead('1') }, { 'meal/a': dead('2') }), []);
  assert.deepEqual(diffRecords({ 'meal/a': live({ name: 'A' }) }, { 'meal/a': dead() }), [{ key: 'meal/a', op: 'del' }]);
  assert.deepEqual(diffRecords({ 'meal/a': dead() }, { 'meal/a': live({ name: 'A' }) }), [{ key: 'meal/a', op: 'add' }]);
  assert.deepEqual(diffRecords({}, {}), []);
  assert.deepEqual(diffRecords(undefined, { a: live(1) }), [{ key: 'a', op: 'add' }]);
});

test('planChange : semaine générée, supprimée, nouvelle semaine (le tirage de la semaine prime sur tout le reste)', () => {
  assert.deepEqual(planChange(null, plan()), ['semaine générée']);
  assert.deepEqual(planChange(plan(), null), ['semaine supprimée']);
  assert.deepEqual(planChange(plan(), plan({ seed: 6, adjust: 1.2, month: 4 }, { 0: { active: 900 } })), ['nouvelle semaine générée']);
});

test('planChange : un jour produit au plus une ligne, la première différence selon la priorité', () => {
  const base = plan();
  const one = (over) => planChange(base, plan({}, { 3: over }));
  assert.deepEqual(one({ active: 900, cheat: true, seed: 99, meals: [] }), ['calories actives du jeudi modifiées']);
  assert.deepEqual(one({ cheat: true, seed: 99, meals: [] }), ['cheat meal du jeudi ajouté']);
  assert.deepEqual(planChange(plan({}, { 3: { cheat: true } }), base), ['cheat meal du jeudi retiré']);
  assert.deepEqual(one({ seed: 99, meals: [], adjust: 1.3 }), ['jeudi régénéré']);
  assert.deepEqual(one({ removed: [['dejeuner', 'm1']], meals: [] }), ['repas retiré le jeudi']);
  assert.deepEqual(planChange(plan({}, { 3: { removed: [['dejeuner', 'm1']], meals: [] } }), base), ['repas rétabli le jeudi']);
  assert.deepEqual(one({ meals: [['dejeuner', 'm2']], tweaks: [['dejeuner', 'm2', 0, 'f', 50]] }), ['repas remplacé le jeudi']);
  assert.deepEqual(one({ tweaks: [['dejeuner', 'm1', 0, 'f', 50]], adjust: 1.1 }), ['retouche de quantités le jeudi']);
  assert.deepEqual(one({ adjust: 1.1 }), ['ajustement du jeudi +10 %']);
});

test('planChange : une ligne par jour touché, puis l\'ajustement et le mois de la semaine ; sinon « planning modifié »', () => {
  const next = plan({ adjust: 0.92, month: 4 }, { 0: { cheat: true }, 5: { active: 10 } });
  assert.deepEqual(planChange(plan(), next), ['cheat meal du lundi ajouté', 'calories actives du samedi modifiées', 'ajustement de la semaine −8 %', 'mois de référence modifié']);
  assert.deepEqual(planChange(plan(), plan({ v: 2 })), ['planning modifié']);
  assert.deepEqual(planChange(plan(), { ...plan(), days: plan().days.slice(0, 5) }), ['planning modifié']);
});

test('planChange : pourcentage arrondi à l\'entier, signe moins typographique, 1,004 donne +0 %', () => {
  const adjust = (v) => planChange(plan(), plan({ adjust: v }))[0];
  assert.equal(adjust(1.004), 'ajustement de la semaine +0 %');
  assert.equal(adjust(0.92), 'ajustement de la semaine −8 %');
  assert.equal(adjust(1.12), 'ajustement de la semaine +12 %');
  assert.equal(adjust(0.8), 'ajustement de la semaine −20 %');
  assert.ok(adjust(0.92).includes('−'));
});

test('describe : libellés de chaque type de clé, avec verbes et préfixe du planning', () => {
  const meal = (name) => live({ id: 'm', name });
  assert.deepEqual(describe({}, { 'meal/m': meal('Soupe') }), [{ key: 'meal/m', text: 'Repas perso ajouté : Soupe' }]);
  assert.deepEqual(texts({ 'meal/m': meal('Soupe') }, { 'meal/m': meal('Soupe bis') }), ['Repas perso modifié : Soupe bis']);
  assert.deepEqual(texts({ 'meal/m': meal('Soupe') }, { 'meal/m': dead() }), ['Repas perso supprimé : Soupe']);
  assert.deepEqual(texts({}, { 'food/f': live({ name: 'Pomme' }) }), ['Aliment perso ajouté : Pomme']);
  assert.deepEqual(texts({ week: live([]) }, { week: live([1]) }), ['Semaine type modifiée']);
  assert.deepEqual(texts({ day: live(null) }, { day: live({ a: 1 }) }), ['« Ma journée » modifiée']);
  assert.deepEqual(texts({ profile: live(null) }, { profile: live({ a: 1 }) }), ['Profil modifié']);
  assert.deepEqual(texts({}, { 'edit/a1': live({ name: 'x' }) }), ['Aliment du recueil modifié (a1)']);
  assert.deepEqual(texts({ 'edit/a1': live({}) }, { 'edit/a1': live({ name: 'x' }) }), ['Aliment du recueil modifié (a1)']);
  assert.deepEqual(texts({ 'edit/a1': live({}) }, { 'edit/a1': dead() }), ["Modification d'aliment du recueil annulée (a1)"]);
  assert.deepEqual(texts({}, { 'del/a1': live(true) }), ['Aliment du recueil masqué (a1)']);
  assert.deepEqual(texts({ 'del/a1': live(true) }, { 'del/a1': dead() }), ['Aliment du recueil rétabli (a1)']);
  assert.deepEqual(texts({}, { 'repl/r1/a1': live('b1') }), ["Remplacement d'aliment ajouté (r1)"]);
  assert.deepEqual(texts({ 'repl/r1/a1': live('b1') }, { 'repl/r1/a1': live('b2') }), ["Remplacement d'aliment modifié (r1)"]);
  assert.deepEqual(texts({ 'repl/r1/a1': live('b1') }, { 'repl/r1/a1': dead() }), ["Remplacement d'aliment supprimé (r1)"]);
  assert.deepEqual(describe({ plan: live(null) }, { plan: live(plan()) }), [{ key: 'plan', text: 'Planificateur : semaine générée' }]);
  assert.deepEqual(texts({ plan: live(plan()) }, { plan: live(null) }), ['Planificateur : semaine supprimée']);
});

test('describe : le nom est nettoyé (une ligne, 60 caractères puis …), l\'identifiant décodé remplace un nom vide, la suppression garde le nom d\'avant', () => {
  const long = 'x'.repeat(80);
  assert.deepEqual(texts({}, { 'meal/a': live({ name: 'Ligne un\n\n  ligne\tdeux ' }) }), ['Repas perso ajouté : Ligne un ligne deux']);
  assert.deepEqual(texts({}, { 'meal/a': live({ name: long }) }), [`Repas perso ajouté : ${'x'.repeat(60)}…`]);
  assert.deepEqual(texts({}, { 'meal/a': live({ name: 'y'.repeat(60) }) }), [`Repas perso ajouté : ${'y'.repeat(60)}`]);
  assert.deepEqual(texts({}, { 'meal/mon%20repas%2Fn%C2%B01': live({ name: '  ' }) }), ['Repas perso ajouté : mon repas/n°1']);
  assert.deepEqual(texts({}, { 'food/%E0%A4%A': live({}) }), []); // clé mal formée : même type inconnu que dans records.js
  assert.deepEqual(texts({ 'food/f': live({ name: 'Avant' }) }, { 'food/f': dead() }), ['Aliment perso supprimé : Avant']);
});

test('describe : plusieurs lignes pour le planning, ordre des clés, clés de type inconnu ignorées, planning identique ou null des deux côtés ignoré', () => {
  const prev = { plan: live(plan()), profile: live({ a: 1 }), 'zzz/1': live(1) };
  const next = { plan: live(plan({ adjust: 1.12 }, { 0: { cheat: true } })), profile: live({ a: 2 }), 'zzz/1': live(2), 'meal/a': live({ name: 'A' }) };
  assert.deepEqual(describe(prev, next), [
    { key: 'meal/a', text: 'Repas perso ajouté : A' },
    { key: 'plan', text: 'Planificateur : cheat meal du lundi ajouté' },
    { key: 'plan', text: 'Planificateur : ajustement de la semaine +12 %' },
    { key: 'profile', text: 'Profil modifié' },
  ]);
  assert.deepEqual(describe({}, { plan: live(null) }), []);
});

test('commitMessage : 0, 1, 2, 20 et 21 changements', () => {
  const lines = (n) => Array.from({ length: n }, (_, i) => `Changement ${i + 1}`);
  const split = (m) => m.split('\n\n');
  assert.equal(commitMessage([]), 'Synchronisation');
  assert.equal(commitMessage(lines(1)), 'Changement 1\n\n- Changement 1');
  assert.equal(commitMessage(lines(2)), 'Changement 1 (+1)\n\n- Changement 1\n- Changement 2');
  const m20 = commitMessage(lines(20));
  assert.equal(split(m20)[0], 'Changement 1 (+19)');
  assert.equal(split(m20)[1].split('\n').length, 20);
  assert.equal(split(m20)[1].split('\n')[19], '- Changement 20');
  const bullets = split(commitMessage(lines(21)))[1].split('\n');
  assert.equal(bullets.length, MESSAGE_MAX_LINES);
  assert.equal(bullets[18], '- Changement 19');
  assert.equal(bullets[19], '- … et 2 autres changements');
  assert.equal(split(commitMessage(lines(21)))[0], 'Changement 1 (+20)');
});

test('commitMessage : sujet de 100 caractères coupé à 71 caractères puis …, premier envoi et migration sans puce', () => {
  const subject = commitMessage(['a'.repeat(100)]).split('\n')[0];
  assert.equal(subject, `${'a'.repeat(SUBJECT_MAX - 1)}…`);
  assert.equal(Array.from(subject).length, SUBJECT_MAX);
  assert.equal(commitMessage(['a'.repeat(72)]).split('\n')[0], 'a'.repeat(72));
  assert.equal(commitMessage(['Un changement'], { first: true }), 'Premier envoi des données');
  assert.equal(commitMessage([], { first: true }), 'Premier envoi des données');
  assert.equal(commitMessage(['Un changement'], { migratedTo: 3 }), 'Migration du dépôt vers le format 3');
});

test('parseCommitMessage : lecture d\'un message parlant avec sa ligne Appareil', () => {
  const message = `${commitMessage(['Repas perso ajouté : A', 'Profil modifié'])}\n\nAppareil : k3f9a0bz`;
  assert.deepEqual(parseCommitMessage(message), { subject: 'Repas perso ajouté : A (+1)', lines: ['Repas perso ajouté : A', 'Profil modifié'], device: 'k3f9a0bz', legacy: false });
  assert.deepEqual(parseCommitMessage('Synchronisation\n\nAppareil : k3f9a0bz'), { subject: 'Synchronisation', lines: [], device: 'k3f9a0bz', legacy: false });
  assert.deepEqual(parseCommitMessage('Premier envoi des données'), { subject: 'Premier envoi des données', lines: [], device: null, legacy: false });
  assert.equal(parseCommitMessage('Sujet\n\n- a\n\nAppareil : court').device, null);
});

test('invariant 10 : un message ancien « sync <appareil> », vide ou en CRLF reste lisible', () => {
  const legacy = { subject: 'Synchronisation (ancienne version)', lines: [], device: 'k3f9a0bz', legacy: true };
  assert.deepEqual(parseCommitMessage('sync k3f9a0bz'), legacy);
  assert.deepEqual(parseCommitMessage('sync k3f9a0bz\n'), legacy);
  assert.deepEqual(parseCommitMessage('sync k3f9a0bz\r\n'), legacy);
  assert.deepEqual(parseCommitMessage(''), { ...legacy, device: null });
  assert.deepEqual(parseCommitMessage(undefined), { ...legacy, device: null });
  assert.deepEqual(parseCommitMessage('Sujet\r\n\r\n- a\r\n- b\r\n\r\nAppareil : k3f9a0bz\r\n'), { subject: 'Sujet', lines: ['a', 'b'], device: 'k3f9a0bz', legacy: false });
});

test('invariant 3 : aucun message ne contient de valeur du profil (âge 41, taille 168, poids 63,5)', () => {
  const profile = (age, heightCm, weightKg) => ({ sex: 'M', age, heightCm, weightKg, weightMinKg: null, weightMaxKg: null, restingKcal: null });
  const lines = describe({ profile: live(profile(30, 180, 75)) }, { profile: live(profile(41, 168, 63.5)) }).map((l) => l.text);
  const message = `${commitMessage(lines)}\n\nAppareil : k3f9a0bz`;
  assert.ok(lines.length === 1);
  for (const forbidden of ['41', '168', '63']) assert.ok(!message.includes(forbidden), forbidden);
  const calories = describe({ plan: live(plan()) }, { plan: live(plan({}, { 0: { active: 987 } })) }).map((l) => l.text).join(' ');
  assert.ok(!calories.includes('987'));
});

test('session de référence (9 commits) : les sujets attendus', () => {
  const user = richUser();
  const states = [];
  const push = (changes = {}) => { const prev = states.at(-1); states.push({ ...(prev ?? {}), ...changes }); };
  const rec = (state) => Object.fromEntries([...toRecords({ ...user, plan: null, meals: [], foods: [], week: null, day: null, foodEdits: {}, deletedFoods: [], replacements: {}, ...state })].map(([k, v]) => [k, live(v)]));
  push({ plan: null, meals: [] });
  push({ plan: plan({ seed: 5 }) });
  push({ plan: plan({ seed: 6 }) });
  push({ plan: plan({ seed: 6 }, { 0: { meals: [['dejeuner', 'm2']] } }) });
  push({ plan: plan({ seed: 6 }, { 0: { meals: [['dejeuner', 'm2']] }, 1: { removed: [['dejeuner', 'm1']], meals: [] } }) });
  push({ plan: plan({ seed: 6, adjust: 1.12 }, { 0: { meals: [['dejeuner', 'm2']] }, 1: { removed: [['dejeuner', 'm1']], meals: [] } }) });
  push({ plan: plan({ seed: 6, adjust: 1.12 }, { 0: { meals: [['dejeuner', 'm2']] }, 1: { removed: [['dejeuner', 'm1']], meals: [] }, 3: { cheat: true } }) });
  push({ meals: [{ id: 'mon-repas', name: 'Mon repas test' }] });
  push({ plan: plan({ seed: 7 }) });
  const subjects = states.map((s, i) => {
    if (i === 0) return commitMessage([], { first: true });
    return commitMessage(describe(rec(states[i - 1]), rec(s)).map((l) => l.text)).split('\n')[0];
  });
  assert.deepEqual(subjects, [
    'Premier envoi des données', 'Planificateur : semaine générée', 'Planificateur : nouvelle semaine générée', 'Planificateur : repas remplacé le lundi',
    'Planificateur : repas retiré le mardi', 'Planificateur : ajustement de la semaine +12 %', 'Planificateur : cheat meal du jeudi ajouté',
    'Repas perso ajouté : Mon repas test', 'Planificateur : nouvelle semaine générée',
  ]);
});
