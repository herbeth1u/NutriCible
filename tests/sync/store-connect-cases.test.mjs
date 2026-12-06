// tests/sync/store-connect-cases.test.mjs — connectSync (lot 5) : scénario de première connexion, cas limites 1, 2, 26 à 29 et 35, bilan exact des compteurs. Fournisseur en mémoire, stockage factice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { memory, setup, stored, boot } from './store-harness.mjs';
import { serialize } from '../../src/sync/file.js';
import { emptyProfile } from '../../src/calc.js';
import { FICTIVE } from '../helpers.mjs';
import { food } from '../format/fixtures.mjs';
import { stampedAt, tomb } from './connect-helpers.mjs';
import { userOf, remoteMeal, seed, INPUT, NOW, ids, remoteRecords, ops, page } from './store-connect-helpers.mjs';

globalThis.fetch = async () => { throw new Error('aucune requête réseau attendue dans ce test'); };

test('local 3 repas, 2 aliments, 80 kg ; dépôt 5 repas, 4 aliments, 70 kg → 5 repas, 4 aliments, 70 kg ; 4 récupérés, 0 envoyé, 1 remplacé', async () => {
  const meals = ['m1', 'm2', 'm3', 'm4', 'm5'].map((n) => remoteMeal(`perso-${n}`, `Repas ${n}`));
  const foods = ['f1', 'f2', 'f3', 'f4'].map((n) => food(`perso-${n}`, `Aliment ${n}`));
  const { S, provider, deps, settle } = await page(userOf({ profile: { ...FICTIVE, weightKg: 80 }, meals: meals.slice(0, 3), foods: foods.slice(0, 2) }), { remote: userOf({ profile: { ...FICTIVE, weightKg: 70 }, meals, foods }), ms: NOW - 5_000 });
  const r = await S.connectSync(INPUT, deps);
  await settle();
  assert.deepEqual(r, { ok: true, first: true, report: { fetched: 4, sent: 0, replaced: 1, replacedKeys: ['profile'] } });
  assert.deepEqual(ids(S.state.user.meals), meals.map((m) => m.id));
  assert.deepEqual(ids(S.state.user.foods), foods.map((f) => f.id));
  assert.equal(S.state.user.profile.weightKg, 70);
  assert.equal(stored('sync-copy').user.profile.weightKg, 80, 'la valeur locale remplacée est dans la copie de sécurité');
  assert.deepEqual(ids(stored('sync-copy').user.meals), ['perso-m1', 'perso-m2', 'perso-m3']);
  assert.match(S.state.ui.toast, /4 récupéré\(s\), 0 envoyé\(s\), 1 remplacé\(s\).*copie de sécurité/);
  assert.equal(ops(provider).includes('push'), false, 'rien à envoyer : le dépôt avait déjà tout');
  assert.equal(S.state.sync.status, 'idle');
  S.stopSync();
});

test('cas 1 : fichier distant absent → tout le local est envoyé, bilan « 0 récupéré, N envoyés », fichier au format courant', async () => {
  const { S, provider, deps, settle } = await page(userOf({ profile: { ...FICTIVE }, meals: [remoteMeal('perso-a', 'A'), remoteMeal('perso-b', 'B')] }));
  const r = await S.connectSync(INPUT, deps);
  await settle();
  assert.deepEqual(r.report, { fetched: 0, sent: 3, replaced: 0, replacedKeys: [] });
  assert.match(S.state.ui.toast, /0 récupéré\(s\), 3 envoyé\(s\), 0 remplacé\(s\)/);
  assert.doesNotMatch(S.state.ui.toast, /copie de sécurité/, 'rien de remplacé : pas de renvoi vers la copie');
  const file = remoteRecords(provider);
  assert.equal(file.status, 'ok');
  assert.deepEqual(Object.keys(file.records).sort(), ['day', 'meal/perso-a', 'meal/perso-b', 'plan', 'profile', 'week']);
  assert.equal(ops(provider).filter((o) => o === 'push').length, 1);
  assert.equal(stored('sync').dirty, false);
  assert.equal(stored('sync').rev !== null, true);
  S.stopSync();
});

test('cas 2 : nouvel appareil sans données, dépôt rempli → tout est récupéré, rien d\'envoyé ; la copie de sécurité est un état vide', async () => {
  const { S, provider, deps, settle } = await page(userOf(), { remote: userOf({ profile: { ...FICTIVE }, meals: [remoteMeal('perso-a', 'A'), remoteMeal('perso-b', 'B')] }) });
  const r = await S.connectSync(INPUT, deps);
  await settle();
  assert.deepEqual(r.report, { fetched: 3, sent: 0, replaced: 0, replacedKeys: [] });
  assert.deepEqual(ids(S.state.user.meals), ['perso-a', 'perso-b']);
  assert.equal(S.state.user.profile.age, FICTIVE.age);
  const copy = stored('sync-copy');
  assert.deepEqual([copy.user.meals, copy.user.foods, copy.user.profile.age ?? null], [[], [], emptyProfile().age ?? null]);
  assert.equal(ops(provider).includes('push'), false);
  S.stopSync();
});

test('cas 35 : données du navigateur effacées → reconnexion = première connexion avec un local vide, tout est récupéré', async () => {
  const { S, provider, deps } = await page(userOf({ profile: { ...FICTIVE }, meals: [remoteMeal('perso-a', 'A')] }));
  await S.connectSync(INPUT, deps);
  S.stopSync();
  memory.clear(); // l'utilisateur efface les données du site
  const S2 = await boot();
  assert.equal(S2.state.sync.status, 'off');
  const env = setup({ provider });
  const r = await S2.connectSync(INPUT, env.deps);
  await env.settle();
  assert.equal(r.first, true);
  assert.deepEqual(r.report, { fetched: 2, sent: 0, replaced: 0, replacedKeys: [] });
  assert.deepEqual(ids(S2.state.user.meals), ['perso-a']);
  S2.stopSync();
});

test('cas 26 : un autre appareil écrit le fichier entre notre lecture et notre envoi → conflit, reprise depuis la lecture, aucune perte', async () => {
  const { S, provider, deps, settle } = await page(userOf({ profile: { ...FICTIVE, weightKg: 80 }, meals: [remoteMeal('perso-a', 'Mon repas')] }));
  const other = userOf({ profile: { ...FICTIVE, weightKg: 70 }, meals: [remoteMeal('perso-b', 'Repas de l\'autre')] });
  const pull = provider.pull.bind(provider);
  let raced = false;
  provider.pull = async (rev) => { const res = await pull(rev); if (!raced) { raced = true; provider.writeRemote(serialize(stampedAt(other, NOW - 1_000, 'bbbbbbbb'), { dataFormat: 8 })); } return res; };
  const r = await S.connectSync(INPUT, deps);
  provider.pull = pull;
  await settle();
  assert.equal(r.ok, true);
  assert.deepEqual(ops(provider).slice(0, 6), ['check', 'pull', 'push', 'pull', 'push', 'check'], 'push refusé (conflit), reprise depuis pull, push accepté');
  assert.deepEqual(ids(S.state.user.meals), ['perso-a', 'perso-b'], 'union');
  assert.equal(S.state.user.profile.weightKg, 70, 'le dépôt l\'emporte au désaccord');
  assert.deepEqual(r.report, { fetched: 1, sent: 1, replaced: 1, replacedKeys: ['profile'] });
  assert.deepEqual(Object.keys(remoteRecords(provider).records).filter((k) => k.startsWith('meal/')), ['meal/perso-a', 'meal/perso-b']);
  assert.equal(stored('sync').dirty, false);
  S.stopSync();
});

test('cas 26 : conflits répétés à chaque envoi → au plus 5 essais, puis abandon propre (rien d\'appliqué, tout remis comme avant)', async () => {
  const { S, provider, deps } = await page(userOf({ meals: [remoteMeal('perso-a', 'A')] }));
  const before = [...memory];
  const push = provider.push.bind(provider);
  provider.push = async (text, rev) => { provider.writeRemote(serialize({}, { dataFormat: 8 })); return push(text, rev); }; // l'autre appareil passe toujours avant
  const r = await S.connectSync(INPUT, deps);
  provider.push = push;
  assert.deepEqual([r.ok, r.kind], [false, 'conflict']);
  assert.equal(ops(provider).filter((o) => o === 'push').length, 5);
  assert.deepEqual([...memory], before);
});

test('cas 27 : profil distant vide (et plus récent), profil local rempli → le local gagne et est envoyé ; le dépôt n\'est pas vidé', async () => {
  const { S, provider, deps, settle } = await page(userOf({ profile: { ...FICTIVE } }), { remote: userOf({ meals: [remoteMeal('perso-b', 'B')] }), ms: NOW + 3_600_000 });
  const r = await S.connectSync(INPUT, deps);
  await settle();
  assert.deepEqual(r.report, { fetched: 1, sent: 1, replaced: 0, replacedKeys: [] });
  assert.equal(S.state.user.profile.age, FICTIVE.age);
  assert.equal(remoteRecords(provider).records.profile.v.age, FICTIVE.age);
  assert.deepEqual(ids(S.state.user.meals), ['perso-b']);
  S.stopSync();
});

test('cas 28 : même clé, valeurs différentes → le dépôt gagne, la valeur locale est dans la copie de sécurité', async () => {
  const { S, deps, settle } = await page(userOf({ meals: [remoteMeal('perso-a', 'Nom local')] }), { remote: userOf({ meals: [remoteMeal('perso-a', 'Nom du dépôt')] }) });
  const r = await S.connectSync(INPUT, deps);
  await settle();
  assert.deepEqual(r.report, { fetched: 0, sent: 0, replaced: 1, replacedKeys: ['meal/perso-a'] });
  assert.equal(S.state.user.meals[0].name, 'Nom du dépôt');
  assert.equal(stored('sync-copy').user.meals[0].name, 'Nom local');
  S.stopSync();
});

test('cas 29 : clé locale, pierre tombale distante → supprimé, la valeur est dans la copie de sécurité', async () => {
  seed(userOf({ meals: [remoteMeal('perso-a', 'À supprimer'), remoteMeal('perso-c', 'À garder')] }));
  const S = await boot();
  const { provider, deps, settle } = setup();
  provider.writeRemote(serialize({ ...stampedAt(userOf({ meals: [remoteMeal('perso-c', 'À garder')] }), NOW - 9_000, 'bbbbbbbb'), 'meal/perso-a': tomb(NOW - 9_000, 'bbbbbbbb') }, { dataFormat: 8 }));
  const r = await S.connectSync(INPUT, deps);
  await settle();
  assert.deepEqual(r.report, { fetched: 0, sent: 0, replaced: 1, replacedKeys: ['meal/perso-a'] });
  assert.deepEqual(ids(S.state.user.meals), ['perso-c']);
  assert.deepEqual(ids(stored('sync-copy').user.meals), ['perso-a', 'perso-c']);
  assert.equal(remoteRecords(provider).records['meal/perso-a'].x, 1, 'la pierre tombale reste dans le dépôt');
  S.stopSync();
});
