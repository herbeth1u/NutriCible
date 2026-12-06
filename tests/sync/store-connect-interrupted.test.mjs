// tests/sync/store-connect-interrupted.test.mjs — marqueur « première connexion en cours » (`sync.connecting`) : une page fermée en pleine connexion ne démarre aucun cycle, et la reprise garde la copie d'origine.
import test from 'node:test';
import assert from 'node:assert/strict';
import { memory, KEY, CONN, boot, setup, setConn, stored } from './store-harness.mjs';
import { parse } from '../../src/sync/file.js';
import { FICTIVE } from '../helpers.mjs';
import { userOf, remoteMeal, fillRemote, seed, INPUT, ops } from './store-connect-helpers.mjs';

globalThis.fetch = async () => { throw new Error('aucune requête réseau attendue dans ce test'); };
const local = () => userOf({ profile: { ...FICTIVE, weightKg: 80 }, meals: [remoteMeal('perso-a', 'Repas local')] });
const remote = () => userOf({ profile: { ...FICTIVE, weightKg: 70 }, meals: [remoteMeal('perso-b', 'Repas du dépôt')] });
const ids = (list) => list.map((m) => m.id);

/** Le disque tel qu'une page fermée en pleine première connexion le laisse : copie d'origine, paramètres, clé `sync` marquée. */
function interruptedDisk(user = local()) {
  seed(user);
  setConn();
  memory.set(KEY('sync-copy'), JSON.stringify({ at: 1_650_000_000_000, user: { ...user, day: null, plan: null } }));
  memory.set(KEY('sync'), JSON.stringify({ v: 1, deviceId: 'abcd1234', repo: CONN.repo, clock: { wall: 0, cnt: 0 }, meta: {}, rev: null, dirty: false, lastSyncAt: null, connecting: true }));
}

test('le marqueur est posé avant la lecture du dépôt et effacé au bilan', async () => {
  seed(local());
  const S = await boot();
  const { provider, deps, settle } = setup();
  fillRemote(provider, remote());
  const pull = provider.pull.bind(provider);
  let during = null;
  provider.pull = async (rev) => { during ??= { sync: stored('sync'), copy: stored('sync-copy') }; return pull(rev); };
  const r = await S.connectSync(INPUT, deps);
  await settle();
  assert.equal(r.ok, true);
  assert.equal(during.sync.connecting, true, 'marqueur posé');
  assert.ok(during.copy, 'copie déjà écrite');
  assert.equal('connecting' in stored('sync'), false, 'marqueur effacé au bilan');
  assert.equal(S.state.sync.interrupted, false);
  S.stopSync();
});

test('page rechargée avec le marqueur : aucun cycle (ni lecture ni envoi), état publié « interrupted », données intactes', async () => {
  interruptedDisk();
  const S = await boot();
  const { provider, deps, settle } = setup();
  S.startSync(deps);
  await settle(600_000);
  assert.equal(S.state.sync.interrupted, true);
  assert.equal(S.state.sync.status, 'off');
  assert.equal(S.state.sync.repo, CONN.repo);
  assert.equal(provider.calls.length, 0);
  assert.equal(S.state.user.profile.weightKg, 80);
});

test('reprise (même dépôt, jeton laissé vide) : première connexion refaite, copie d\'origine gardée telle quelle, le dépôt l\'emporte', async () => {
  interruptedDisk();
  const copyBefore = memory.get(KEY('sync-copy'));
  const S = await boot();
  const { provider, deps, settle } = setup();
  fillRemote(provider, remote());
  const r = await S.connectSync({ repo: CONN.repo, token: '' }, deps);
  await settle();
  assert.deepEqual([r.ok, r.first], [true, true]);
  assert.deepEqual(r.report, { fetched: 1, sent: 1, replaced: 1, replacedKeys: ['profile'] });
  assert.equal(memory.get(KEY('sync-copy')), copyBefore, 'la copie n\'est pas réécrite');
  assert.equal(S.state.user.profile.weightKg, 70);
  assert.deepEqual(ids(S.state.user.meals), ['perso-a', 'perso-b']);
  assert.equal('connecting' in stored('sync'), false);
  assert.equal(stored('sync').deviceId, 'abcd1234', 'identifiant d\'appareil conservé');
  assert.equal(S.state.sync.interrupted, false);
  assert.equal(S.state.sync.status, 'idle');
  S.stopSync();
});

test('interruption après l\'application des données du dépôt : la reprise ne perd rien et n\'envoie pas de valeur périmée', async () => {
  const merged = userOf({ profile: { ...FICTIVE, weightKg: 70 }, meals: [remoteMeal('perso-a', 'Repas local'), remoteMeal('perso-b', 'Repas du dépôt')] });
  interruptedDisk(merged);
  memory.set(KEY('sync-copy'), JSON.stringify({ at: 1_650_000_000_000, user: { ...local(), day: null, plan: null } }));
  const copyBefore = memory.get(KEY('sync-copy'));
  const S = await boot();
  const { provider, deps, settle } = setup();
  fillRemote(provider, remote());
  const r = await S.connectSync({ repo: CONN.repo, token: '' }, deps);
  await settle();
  assert.equal(r.ok, true);
  assert.equal(S.state.user.profile.weightKg, 70);
  assert.deepEqual(ids(S.state.user.meals), ['perso-a', 'perso-b']);
  assert.equal(memory.get(KEY('sync-copy')), copyBefore, 'la copie d\'avant la fusion reste la référence');
  const file = parse(provider.remote().text, { dataFormat: 8 }).records;
  assert.equal(file.profile.v.weightKg, 70, 'le dépôt n\'est pas écrasé par une valeur périmée');
  assert.equal(file['meal/perso-a'].v.name, 'Repas local');
  S.stopSync();
});

test('connexion à un autre dépôt après une interruption : première connexion complète, nouvelle copie (cas 31)', async () => {
  interruptedDisk();
  const S = await boot();
  const { provider, deps, settle } = setup();
  fillRemote(provider, remote());
  const r = await S.connectSync({ repo: 'octo/autre', token: CONN.token }, deps);
  await settle();
  assert.deepEqual([r.ok, r.first], [true, true]);
  assert.notEqual(stored('sync-copy').at, 1_650_000_000_000);
  assert.equal(stored('sync').repo, 'octo/autre');
  assert.equal('connecting' in stored('sync'), false);
  S.stopSync();
});

test('abandon d\'une reprise (dépôt injoignable) : le marqueur reste, rien d\'autre ne change', async () => {
  interruptedDisk();
  const S = await boot();
  const { provider, deps } = setup();
  fillRemote(provider, remote());
  provider.failNext('pull', 'network');
  const before = [...memory];
  const r = await S.connectSync({ repo: CONN.repo, token: '' }, deps);
  assert.deepEqual([r.ok, r.kind], [false, 'network']);
  assert.deepEqual([...memory], before);
  assert.equal(stored('sync').connecting, true);
  assert.equal(ops(provider).includes('push'), false);
});
