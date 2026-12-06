// tests/sync/store-connect.test.mjs — connectSync (lot 5, § 5.5) : ordre sûr des appels, abandons propres, jeton, connexions concurrentes. Fournisseur en mémoire, stockage factice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { memory, KEY, CONN, boot, setup, stored } from './store-harness.mjs';
import { createMemoryProvider } from './helpers.mjs';
import { SyncError } from '../../src/sync/errors.js';
import { serialize } from '../../src/sync/file.js';
import { FICTIVE } from '../helpers.mjs';
import { trace, photo, userOf, remoteMeal, fillRemote, seed, INPUT } from './store-connect-helpers.mjs';

globalThis.fetch = async () => { throw new Error('aucune requête réseau attendue dans ce test'); };
const DATA_KEYS = ['profile', 'meals', 'foods', 'foodEdits', 'deletedFoods', 'replacements', 'week', 'day', 'plan'];
const localUser = () => userOf({ profile: { ...FICTIVE, weightKg: 80 }, meals: [remoteMeal('perso-a', 'Repas local')] });
const remoteUser = () => userOf({ profile: { ...FICTIVE, weightKg: 70 }, meals: [remoteMeal('perso-b', 'Repas du dépôt')] });

/** Page démarrée sur un appareil qui a déjà des données, et dépôt garni (ou non). */
async function page({ remote = remoteUser(), extra } = {}) {
  seed(localUser());
  const S = await boot();
  const env = setup(extra);
  if (remote) fillRemote(env.provider, remote);
  return { S, ...env };
}

test('ordre sûr : contrôle, copie de sécurité, paramètres, lecture, et seulement ensuite les données ; aucun envoi avant la copie', async () => {
  const { S, provider, deps } = await page();
  const t = trace(provider);
  const r = await S.connectSync(INPUT, deps);
  t.stop();
  assert.equal(r.ok, true);
  const at = (entry) => t.log.indexOf(entry);
  assert.ok(at('net:check') >= 0 && at('net:check') < at('set:sync-copy'), 'check avant la copie');
  assert.ok(at('set:sync-copy') < at('set:sync-conn'), 'copie avant sync-conn');
  assert.ok(at('set:sync-conn') < at('net:pull'), 'sync-conn avant la lecture');
  assert.ok(at('set:sync-copy') < at('net:pull'), 'copie avant la lecture');
  const beforePull = t.log.slice(0, at('net:pull'));
  assert.deepEqual(beforePull.filter((e) => e.startsWith('set:')).map((e) => e.slice(4)).filter((k) => DATA_KEYS.includes(k)), [], 'aucune donnée écrite avant la lecture');
  assert.deepEqual(beforePull.filter((e) => e.startsWith('rm:')), [], 'rien de supprimé avant la lecture');
  const firstData = t.log.findIndex((e) => e.startsWith('set:') && DATA_KEYS.includes(e.slice(4)));
  assert.ok(firstData > at('net:pull'), 'les données ne sont écrites qu\'après la lecture');
  const firstPush = at('net:push');
  assert.ok(firstPush > at('set:sync-copy'), 'aucun envoi avant la copie de sécurité');
  assert.equal(t.log.filter((e) => e === 'net:check').length >= 1, true);
  S.stopSync();
});

test('ordre sûr, dépôt vide : la copie est écrite avant le premier envoi au dépôt', async () => {
  const { S, provider, deps } = await page({ remote: null });
  const t = trace(provider);
  assert.equal((await S.connectSync(INPUT, deps)).ok, true);
  t.stop();
  assert.ok(t.log.indexOf('set:sync-copy') < t.log.indexOf('net:push'));
  assert.equal(t.log.indexOf('net:pull') < t.log.indexOf('net:push'), true);
  S.stopSync();
});

test('jeton refusé (check) : abandon, résultat typé, état et stockage strictement identiques, aucune lecture', async () => {
  const { S, provider, deps } = await page();
  provider.failNext('check', 'auth');
  const before = photo(S);
  const t = trace(provider);
  const r = await S.connectSync(INPUT, deps);
  t.stop();
  assert.deepEqual([r.ok, r.kind], [false, 'auth']);
  assert.match(r.message, /Jeton refusé/);
  assert.deepEqual(photo(S), before);
  assert.deepEqual(t.log, ['net:check'], 'rien d\'écrit, rien de lu');
  assert.equal(memory.has(KEY('sync-copy')), false);
  assert.ok(!r.message.includes(CONN.token));
});

test('dépôt public : refusé, état et stockage identiques, aucune copie, aucune lecture', async () => {
  seed(localUser());
  const S = await boot();
  const provider = createMemoryProvider({ isPrivate: false });
  const { deps } = setup({ provider });
  const before = photo(S);
  const t = trace(provider);
  const r = await S.connectSync(INPUT, deps);
  t.stop();
  assert.deepEqual([r.ok, r.kind], [false, 'public']);
  assert.deepEqual(photo(S), before);
  assert.deepEqual(t.log, ['net:check']);
});

test('dépôt introuvable ou réseau coupé au contrôle : abandon identique', async () => {
  for (const kind of ['notfound', 'network']) {
    const { S, provider, deps } = await page();
    provider.failNext('check', kind);
    const before = photo(S);
    const r = await S.connectSync(INPUT, deps);
    assert.deepEqual([r.ok, r.kind], [false, kind]);
    assert.deepEqual(photo(S), before, kind);
  }
});

test('copie de sécurité impossible à écrire : connexion abandonnée, rien n\'a changé, le dépôt n\'est ni lu ni écrit', async () => {
  const { S, provider, deps } = await page();
  const before = photo(S);
  const ls = globalThis.localStorage;
  const { setItem } = ls;
  ls.setItem = (k, v) => { if (k === KEY('sync-copy')) throw new Error('quota'); setItem.call(ls, k, v); };
  const t = trace(provider);
  const r = await S.connectSync(INPUT, deps);
  t.stop();
  ls.setItem = setItem;
  assert.deepEqual([r.ok, r.kind], [false, 'storage']);
  assert.match(r.message, /copie de sécurité/);
  assert.deepEqual(photo(S), before);
  assert.deepEqual(t.log.filter((e) => e.startsWith('net:')), ['net:check'], 'ni lecture ni envoi');
});

test('paramètres impossibles à écrire après la copie : abandon, la copie écrite est retirée, stockage identique', async () => {
  const { S, provider, deps } = await page();
  const before = photo(S);
  const ls = globalThis.localStorage;
  const { setItem } = ls;
  ls.setItem = (k, v) => { if (k === KEY('sync-conn')) throw new Error('quota'); setItem.call(ls, k, v); };
  const r = await S.connectSync(INPUT, deps);
  ls.setItem = setItem;
  assert.deepEqual([r.ok, r.kind], [false, 'storage']);
  assert.deepEqual(photo(S), before);
  assert.equal(provider.calls.some((c) => c.op === 'pull' || c.op === 'push'), false);
});

test('lecture en échec avant toute application : abandon, copie et paramètres retirés, état et stockage identiques', async () => {
  for (const kind of ['network', 'server', 'ratelimit']) {
    const { S, provider, deps } = await page();
    provider.failNext('pull', kind, kind === 'ratelimit' ? { retryAfterMs: 60_000 } : undefined);
    const before = photo(S);
    const r = await S.connectSync(INPUT, deps);
    assert.deepEqual([r.ok, r.kind], [false, kind]);
    assert.deepEqual(photo(S), before, kind);
    assert.equal(S.state.sync.hasCopy, false);
  }
});

test('dépôt vide, envoi refusé (jeton sans droit d\'écriture) : rien n\'a été appliqué, donc tout est remis comme avant', async () => {
  const { S, provider, deps } = await page({ remote: null });
  provider.failNext('push', 'auth');
  const before = photo(S);
  const r = await S.connectSync(INPUT, deps);
  assert.deepEqual([r.ok, r.kind], [false, 'auth']);
  assert.deepEqual(photo(S), before);
});

test('fichier distant d\'un format plus récent (blocked) : rien n\'est modifié, rien n\'est écrit au dépôt, tout est remis comme avant', async () => {
  const { S, provider, deps } = await page({ remote: null });
  provider.writeRemote(serialize({ profile: { t: '1700000000000.0000.bbbbbbbb', v: null } }, { dataFormat: 9 }));
  const before = photo(S);
  const remoteBefore = provider.remote().text;
  const r = await S.connectSync(INPUT, deps);
  assert.deepEqual([r.ok, r.kind], [false, 'blocked']);
  assert.match(r.message, /plus récente/);
  assert.deepEqual(photo(S), before);
  assert.equal(provider.remote().text, remoteBefore);
  assert.equal(provider.calls.some((c) => c.op === 'push'), false);
});

test('fichier distant non reconnu (format) : refus, rien n\'est modifié, le fichier n\'est pas touché', async () => {
  const { S, provider, deps } = await page({ remote: null });
  provider.writeRemote('{"app":"autre chose"}');
  const before = photo(S);
  const r = await S.connectSync(INPUT, deps);
  assert.deepEqual([r.ok, r.kind], [false, 'format']);
  assert.deepEqual(photo(S), before);
  assert.equal(provider.remote().text, '{"app":"autre chose"}');
});

test('échec de l\'envoi APRÈS l\'application : l\'appareil reste connecté, `dirty` demande un nouvel envoi, l\'erreur est signalée sans le jeton', async () => {
  const { S, provider, deps, settle } = await page({ remote: remoteUser() });
  provider.failNext('push', 'server');
  const r = await S.connectSync(INPUT, deps);
  assert.equal(r.ok, true);
  assert.equal(r.pending.kind, 'server');
  assert.ok(!JSON.stringify(r).includes(CONN.token));
  assert.equal(S.state.user.profile.weightKg, 70, 'le dépôt a été appliqué');
  assert.equal(stored('sync').dirty, true);
  assert.equal(stored('sync-conn').repo, CONN.repo);
  await settle(120_000);
  assert.equal(S.state.sync.status, 'idle', 'le moteur renvoie les modifications');
  assert.equal(stored('sync').dirty, false);
  S.stopSync();
});

test('paramètres invalides : refus sans toucher à rien (dépôt, jeton, aucun stockage)', async () => {
  seed(localUser());
  const S = await boot();
  const { provider, deps } = setup();
  const before = photo(S);
  for (const [input, fragment] of [[{ repo: 'pas un depot', token: 'x' }, /Dépôt invalide/], [{ repo: 'octo/prive', token: '   ' }, /Jeton/], [{}, /Dépôt invalide/]]) {
    const r = await S.connectSync(input, deps);
    assert.equal(r.ok, false);
    assert.equal(r.kind, 'invalid');
    assert.match(r.message, fragment);
  }
  assert.deepEqual(photo(S), before);
  assert.equal(provider.calls.length, 0);
});

test('invariant 8 : le jeton n\'est écrit que sous sync-conn, jamais dans l\'état publié, le bilan ni la copie de sécurité', async () => {
  const { S, deps, settle } = await page();
  const r = await S.connectSync({ repo: 'https://github.com/octo/prive.git', token: `  ${CONN.token}\n` }, deps);
  await settle();
  assert.equal(r.ok, true);
  assert.equal(stored('sync-conn').token, CONN.token, 'jeton nettoyé');
  assert.equal(stored('sync-conn').repo, 'octo/prive', 'adresse réduite');
  for (const [k, v] of memory) if (k !== KEY('sync-conn')) assert.ok(!v.includes(CONN.token), `${k} contient le jeton`);
  assert.ok(!JSON.stringify(S.state).includes(CONN.token));
  assert.ok(!JSON.stringify(r).includes(CONN.token));
  S.stopSync();
});

test('connexions simultanées : la seconde est refusée (busy) sans rien modifier, la première aboutit', async () => {
  const { S, provider, deps, settle } = await page();
  provider.setLatency(50);
  const first = S.connectSync(INPUT, deps);
  const second = await S.connectSync(INPUT, deps);
  assert.deepEqual([second.ok, second.kind], [false, 'busy']);
  await settle(5_000);
  assert.equal((await first).ok, true);
  S.stopSync();
});

test('SyncError du fournisseur : seul le texte du § 5.4 est rendu, jamais le message d\'origine (qui pourrait citer le jeton)', async () => {
  const { S, provider, deps } = await page();
  provider.failNext('check', new SyncError('auth', `Bad credentials ${CONN.token}`));
  const r = await S.connectSync(INPUT, deps);
  assert.equal(r.kind, 'auth');
  assert.ok(!r.message.includes(CONN.token) && !r.message.includes('Bad credentials'));
});
