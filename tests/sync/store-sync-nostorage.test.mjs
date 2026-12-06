// tests/sync/store-sync-nostorage.test.mjs — stockage indisponible (cas limite 33, navigation privée) : la synchronisation reste `off`, aucune requête, l'appli démarre.
// Fichier à part : l'indisponibilité du stockage est détectée une fois, à l'import de src/store/storage.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFakeTimers, createMemoryProvider } from './helpers.mjs';

Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('SecurityError : stockage refusé'); } });
globalThis.fetch = async () => { throw new Error('aucune requête réseau attendue'); };
const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data');
const load = async (file) => JSON.parse(await readFile(join(DATA, file), 'utf8'));

test('stockage indisponible : l\'appli démarre en mémoire, la synchronisation reste off et n\'émet aucune requête', async () => {
  const S = await import('../../src/store.js');
  await S.init(load);
  assert.equal(S.state.error, '');
  assert.equal(S.state.storageOk, false);
  const timers = createFakeTimers();
  const provider = createMemoryProvider();
  S.startSync({ provider, timers, now: timers.now, env: null, locks: null });
  await timers.advance(120_000);
  assert.equal(S.state.sync.status, 'off');
  assert.equal(provider.calls.length, 0);
  assert.equal(timers.pending(), 0);
  assert.equal(await S.syncNow(), null);
});
