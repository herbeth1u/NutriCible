// tests/sync/providers.test.mjs — registre des fournisseurs, fabrique `createProvider`, fournisseur en mémoire des tests, et suite de contrat
// exécutée sur le fournisseur en mémoire et sur le fournisseur GitHub à faux `fetch`. Un futur fournisseur devra passer `runProviderContract`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createProvider, providers } from '../../src/sync/providers/index.js';
import { createGithubProvider } from '../../src/sync/providers/github.js';
import { SyncError } from '../../src/sync/errors.js';
import { createFakeGithub, FAKE_TOKEN } from './fake-github.mjs';
import { createMemoryProvider } from './helpers.mjs';
import { CONTRACT_CASES, runProviderContract } from './provider-contract.mjs';

globalThis.fetch = () => { throw new Error('appel réseau réel interdit dans les tests'); }; // aucun réseau : les fournisseurs reçoivent un faux fetch

test('registre : github, et lui seul, fabriqué par createGithubProvider', () => {
  assert.deepEqual(Object.keys(providers), ['github']);
  assert.equal(providers.github, createGithubProvider);
  assert.ok(Object.isFrozen(providers));
});

test('createProvider : fabrique le fournisseur de conn.provider et lui passe conn et deps', async () => {
  const gh = createFakeGithub();
  const p = createProvider({ provider: 'github', ...gh.conn }, { fetch: gh.fetch, label: 'dev-1' });
  assert.equal(p.id, 'github');
  assert.deepEqual(await p.check(), { ok: true, isPrivate: true });
  assert.equal(gh.fetch.calls.length, 1);
  await p.push('{}', null);
  assert.equal(gh.state.file.message, 'sync dev-1');
});

test('createProvider : identifiant inconnu → erreur claire qui liste les fournisseurs, sans le jeton', () => {
  const bad = [{ provider: 'gitlab', repo: 'a/b', token: FAKE_TOKEN }, { provider: undefined, token: FAKE_TOKEN }, { provider: 'constructor' }, { provider: '__proto__' }, { provider: 'toString' }, { provider: 42 }, null, undefined];
  for (const conn of bad) {
    assert.throws(() => createProvider(conn, {}), (e) => e instanceof Error && /Fournisseur de synchronisation inconnu/.test(e.message) && /github/.test(e.message) && !e.message.includes(FAKE_TOKEN), String(conn?.provider));
  }
});

test('createProvider : un identifiant très long est tronqué dans le message', () => {
  assert.throws(() => createProvider({ provider: 'x'.repeat(500) }, {}), (e) => e.message.length < 200);
});

test('fournisseur en mémoire : révision, conflict, unchanged, écriture par un autre appareil', async () => {
  const m = createMemoryProvider();
  assert.deepEqual(await m.pull(null), { status: 'empty' });
  const { rev } = await m.push('v1', null);
  m.writeRemote('v2'); // un autre appareil
  await assert.rejects(m.push('v3', rev), (e) => e instanceof SyncError && e.kind === 'conflict');
  assert.equal(m.remote().text, 'v2');
  assert.deepEqual(m.calls.map((c) => c.op), ['pull', 'push', 'push']);
});

test('fournisseur en mémoire : panne injectée une seule fois par opération, latence via `wait`', async () => {
  const waits = [];
  const m = createMemoryProvider({ wait: async (ms) => { waits.push(ms); } });
  m.failNext('pull', 'ratelimit', { retryAfterMs: 4000 });
  m.failNext('push', 'network');
  await assert.rejects(m.pull(null), (e) => e.kind === 'ratelimit' && e.retryAfterMs === 4000);
  assert.deepEqual(await m.pull(null), { status: 'empty' }, 'la panne ne se répète pas');
  await assert.rejects(m.push('x', null), (e) => e.kind === 'network');
  assert.ok((await m.push('x', null)).rev, 'puis l\'écriture passe');
  m.failNext('check', new SyncError('auth', 'jeton refusé'));
  await assert.rejects(m.check(), (e) => e.kind === 'auth');
  assert.deepEqual(waits, []);
  m.setLatency(250);
  await m.check();
  await m.pull(null);
  assert.deepEqual(waits, [250, 250]);
  assert.equal((await createMemoryProvider({ isPrivate: false }).check()).isPrivate, false);
});

// La suite de contrat : le même cahier des charges pour le fournisseur en mémoire et pour GitHub (faux fetch avec état).
runProviderContract('mémoire', ({ isPrivate }) => createMemoryProvider({ isPrivate }));
runProviderContract('GitHub (fetch simulé)', ({ isPrivate }) => {
  const gh = createFakeGithub({ isPrivate });
  return createGithubProvider(gh.conn, { fetch: gh.fetch, label: 'dev-1' });
});

test('contrat : un fournisseur qui l\'enfreint est refusé (contrôle négatif : écrase sans contrôle de révision)', async () => {
  const make = ({ isPrivate } = {}) => {
    const lax = createMemoryProvider({ isPrivate });
    lax.push = async (text, _rev, options) => { lax.writeRemote(text, options?.message); return { rev: { sha: lax.remote().sha } }; };
    return lax;
  };
  const failed = [];
  for (const { title, run } of CONTRACT_CASES) await Promise.resolve().then(() => run(make)).catch(() => failed.push(title));
  assert.deepEqual(failed, ['conflict : écriture sur une révision périmée', 'conflict : création sur un fichier qui existe déjà (sans révision)']);
});
