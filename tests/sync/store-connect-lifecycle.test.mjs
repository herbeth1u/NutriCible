// tests/sync/store-connect-lifecycle.test.mjs — connectSync, disconnectSync, restoreSyncCopy (lot 5) : cas 30, 31 et 40, mise à niveau du dépôt à la connexion. Fournisseur en mémoire, stockage factice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { memory, KEY, CONN, setup, stored } from './store-harness.mjs';
import { createMemoryProvider } from './helpers.mjs';
import { serialize } from '../../src/sync/file.js';
import { parseBackup } from '../../src/backup.js';
import { FICTIVE } from '../helpers.mjs';
import { stampedAt } from './connect-helpers.mjs';
import { backup, remoteOf } from './upgrade-fixtures.mjs';
import { userOf, remoteMeal, INPUT, NOW, ids, remoteRecords, ops, page } from './store-connect-helpers.mjs';

globalThis.fetch = async () => { throw new Error('aucune requête réseau attendue dans ce test'); };

test('cas 30 : reconnexion au même dépôt après déconnexion → pas de première connexion, ni copie ni réconciliation, fusion normale', async () => {
  const { S, provider, deps, settle } = await page(userOf({ meals: [remoteMeal('perso-a', 'A')] }));
  await S.connectSync(INPUT, deps);
  await settle();
  const copyAt = stored('sync-copy').at;
  const meta = JSON.stringify(stored('sync').meta);
  const dev = stored('sync').deviceId;
  assert.deepEqual(S.disconnectSync(), { ok: true });
  assert.equal(memory.has(KEY('sync-conn')), false);
  S.saveMeal({ name: 'Ajouté hors ligne', category: 'Déjeuner', tags: [], time: 10, notes: '', prep: '', variant: '', items: [['aliment-recueil-01', 100]], internal: [] });
  const env = setup({ provider });
  const t = provider.calls.length;
  const r = await S.connectSync(INPUT, env.deps);
  assert.deepEqual(r, { ok: true, first: false, report: null });
  assert.equal(stored('sync-copy').at, copyAt, 'la copie de sécurité d\'origine est gardée');
  assert.equal(stored('sync').deviceId, dev);
  assert.equal(stored('sync').repo, CONN.repo);
  assert.ok(JSON.stringify(stored('sync').meta).length >= meta.length, 'meta conservé');
  await env.settle();
  assert.equal(S.state.user.meals.length, 2);
  assert.equal(Object.keys(remoteRecords(provider).records).filter((k) => k.startsWith('meal/')).length, 2, 'le repas ajouté est envoyé par la fusion normale');
  assert.equal(ops(provider).slice(t)[0], 'check');
  S.stopSync();
});

test('cas 30 : mêmes paramètres, jeton laissé vide → le jeton enregistré pour ce dépôt est conservé ; autre dépôt sans jeton : refusé', async () => {
  const { S, deps, settle } = await page(userOf({ meals: [remoteMeal('perso-a', 'A')] }));
  await S.connectSync(INPUT, deps);
  await settle();
  const again = await S.connectSync({ repo: CONN.repo, token: '' }, deps);
  assert.deepEqual([again.ok, again.first], [true, false]);
  assert.equal(stored('sync-conn').token, CONN.token);
  const other = await S.connectSync({ repo: 'octo/autre', token: '' }, deps);
  assert.deepEqual([other.ok, other.kind], [false, 'invalid']);
  S.stopSync();
});

test('cas 31 : changement vers un autre dépôt → première connexion complète : nouvelle copie, meta réinitialisé, deviceId gardé', async () => {
  const { S, deps, settle } = await page(userOf({ profile: { ...FICTIVE }, meals: [remoteMeal('perso-a', 'A')] }));
  await S.connectSync(INPUT, deps);
  await settle();
  S.saveMeal({ name: 'Après la première connexion', category: 'Déjeuner', tags: [], time: 10, notes: '', prep: '', variant: '', items: [['aliment-recueil-01', 100]], internal: [] });
  await settle();
  const dev = stored('sync').deviceId;
  const second = createMemoryProvider();
  second.writeRemote(serialize(stampedAt(userOf({ meals: [remoteMeal('perso-z', 'Z')] }), NOW - 9_000, 'bbbbbbbb'), { dataFormat: 8 }));
  const env = setup({ provider: second });
  const r = await S.connectSync({ repo: 'octo/autre', token: CONN.token }, env.deps);
  await env.settle();
  assert.equal(r.first, true);
  assert.deepEqual(r.report, { fetched: 1, sent: 3, replaced: 0, replacedKeys: [] }, 'profil et deux repas locaux envoyés, un repas récupéré');
  assert.equal(stored('sync').repo, 'octo/autre');
  assert.equal(stored('sync').deviceId, dev);
  assert.equal(stored('sync-copy').user.meals.length, 2, 'nouvelle copie : l\'état au moment du changement');
  assert.equal(S.state.user.meals.length, 3);
  assert.equal(S.state.sync.repo, 'octo/autre');
  S.stopSync();
});

test('mise à niveau du dépôt à la connexion : le fichier ancien est migré en mémoire, réécrit au format courant, aucune donnée locale perdue', async () => {
  for (const f of [1, 3, 4, 5, 7]) {
    const { S, provider, deps, settle } = await page(userOf({ meals: [remoteMeal('local-seul', 'Seulement ici')] }));
    provider.writeRemote(serialize(remoteOf(f), { dataFormat: f }));
    const r = await S.connectSync(INPUT, deps);
    await settle();
    assert.equal(r.ok, true, `format ${f}`);
    const file = remoteRecords(provider);
    assert.equal(file.status, 'ok', `format ${f} : le fichier est au format courant`);
    const expected = parseBackup(backup(f)).data;
    assert.deepEqual(ids(S.state.user.meals), ['local-seul', 'perso-m1', 'perso-m2'], `format ${f}`);
    assert.deepEqual(S.state.user.meals.find((m) => m.id === 'perso-m1'), expected.meals.find((m) => m.id === 'perso-m1'), `format ${f} : repas migré`);
    assert.equal(S.state.user.profile.age, expected.profile.age);
    assert.ok(!('longActiveKcal' in S.state.user.profile));
    assert.deepEqual(file.records['meal/local-seul'].v.name, 'Seulement ici', 'la donnée locale seule est envoyée');
    assert.ok(ops(provider).indexOf('pull') < ops(provider).indexOf('push'), 'lecture avant tout envoi');
    S.stopSync();
  }
});

test('déconnexion (§ 5.6) : le jeton est supprimé, les données, l\'état de synchronisation et la copie de sécurité restent, le moteur s\'arrête', async () => {
  const { S, provider, deps, settle } = await page(userOf({ meals: [remoteMeal('perso-a', 'A')] }));
  await S.connectSync(INPUT, deps);
  await settle();
  const n = provider.calls.length;
  assert.deepEqual(S.disconnectSync(), { ok: true });
  assert.equal(memory.has(KEY('sync-conn')), false);
  for (const k of ['sync', 'sync-copy', 'meals']) assert.equal(memory.has(KEY(k)), true, k);
  assert.equal(S.state.sync.repo, '');
  assert.equal(S.state.sync.hasCopy, true);
  assert.match(S.state.ui.toast, /Synchronisation désactivée/);
  await settle(300_000);
  assert.equal(provider.calls.length, n, 'plus aucun appel');
  assert.deepEqual(S.disconnectSync(), { ok: true }, 'sans effet la seconde fois');
});

test('cas 40 : restauration de la copie de sécurité → valeurs restaurées horodatées à neuf, clés absentes de la copie supprimées, le tout propagé', async () => {
  const { S, provider, deps, settle } = await page(userOf({ profile: { ...FICTIVE, weightKg: 80 }, meals: [remoteMeal('perso-a', 'Local')] }), { remote: userOf({ profile: { ...FICTIVE, weightKg: 70 }, meals: [remoteMeal('perso-b', 'Distant')] }) });
  await S.connectSync(INPUT, deps);
  await settle();
  assert.equal(S.state.user.profile.weightKg, 70);
  assert.deepEqual(ids(S.state.user.meals), ['perso-a', 'perso-b']);
  const before = remoteRecords(provider).records;
  const r = await S.restoreSyncCopy();
  await settle();
  assert.deepEqual(r, { ok: true, sent: true });
  assert.equal(S.state.user.profile.weightKg, 80);
  assert.deepEqual(ids(S.state.user.meals), ['perso-a'], 'le repas du dépôt, absent de la copie, est supprimé');
  const after = remoteRecords(provider).records;
  assert.equal(after.profile.v.weightKg, 80);
  assert.ok(after.profile.t > before.profile.t, 'nouvel horodatage');
  assert.equal(after['meal/perso-b'].x, 1, 'pierre tombale propagée');
  assert.equal(after['meal/perso-a'].v.name, 'Local');
  assert.match(S.state.ui.toast, /restaurée/);
  S.stopSync();
});

test('restauration sans copie de sécurité : refus typé, rien ne change', async () => {
  const { S } = await page(userOf({ meals: [remoteMeal('perso-a', 'A')] }));
  const before = JSON.stringify(S.state.user);
  assert.deepEqual(await S.restoreSyncCopy(), { ok: false, kind: 'nocopy', message: 'Aucune copie de sécurité à restaurer.' });
  assert.equal(JSON.stringify(S.state.user), before);
});
