// tests/sync/github-errors.test.mjs — erreurs du fournisseur GitHub (§ 3.8) : chaque ligne de la correspondance, pour check, pull et push, et le délai de reprise (retryAfterMs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGithubProvider } from '../../src/sync/providers/github.js';
import { SyncError } from '../../src/sync/errors.js';
import { FAKE_REPO, FAKE_TOKEN } from './fake-github.mjs';
import { createFakeFetch } from './helpers.mjs';

const CONN = { repo: FAKE_REPO, token: FAKE_TOKEN };
globalThis.fetch = () => { throw new Error('appel réseau réel interdit dans les tests'); }; // aucun réseau

const answer = (reply) => {
  const fetch = createFakeFetch([{ url: /.*/, reply }]);
  return { p: createGithubProvider(CONN, { fetch, label: 'dev-1' }), fetch };
};
const OPS = { check: (p) => p.check(), pull: (p) => p.pull(null), push: (p) => p.push('{}', { sha: 's1' }) };
const isSync = (kind) => (e) => e instanceof SyncError && e.kind === kind;
const inSeconds = (s) => String(Math.floor(Date.now() / 1000) + s);

// ---- § 3.8 : correspondance des erreurs, pour chaque opération ----
const MAPPING = [
  ['401', { status: 401 }, 'auth'],
  ['403 hors limite de débit', { status: 403 }, 'auth'],
  ['403 x-ratelimit-remaining: 0', { status: 403, headers: { 'x-ratelimit-remaining': '0' } }, 'ratelimit'],
  ['403 Retry-After', { status: 403, headers: { 'retry-after': '5' } }, 'ratelimit'],
  ['429', { status: 429 }, 'ratelimit'],
  ['429 x-ratelimit-remaining: 0', { status: 429, headers: { 'x-ratelimit-remaining': '0' } }, 'ratelimit'],
  ['404', { status: 404 }, 'notfound'],
  ['409', { status: 409, json: { message: 'does not match' } }, 'conflict'],
  ['422 « sha »', { status: 422, json: { message: 'Invalid request.\n\n"sha" wasn\'t supplied.' } }, 'conflict'],
  ['422 autre', { status: 422, json: { message: 'Validation Failed' } }, 'server'],
  ['500', { status: 500 }, 'server'],
  ['502', { status: 502, text: '<html>Bad Gateway</html>' }, 'server'],
  ['503', { status: 503 }, 'server'],
  ['statut imprévu (418)', { status: 418 }, 'server'],
  ['échec de fetch', { error: new TypeError('Failed to fetch') }, 'network'],
];
for (const [op, run] of Object.entries(OPS)) {
  for (const [title, reply, kind] of MAPPING) {
    if (op === 'pull' && title === '404') continue; // un fichier absent est `empty`, pas une erreur (testé plus bas)
    test(`erreurs § 3.8 : ${op}, ${title} → ${kind}`, async () => {
      await assert.rejects(run(answer(reply).p), isSync(kind));
    });
  }
}

test('ratelimit : retryAfterMs vient de Retry-After (secondes), sinon de x-ratelimit-reset (secondes epoch) moins l\'heure courante', async () => {
  const run = (headers, status = 403) => assert.rejects(answer({ status, headers }).p.pull(null), (e) => { run.err = e; return e.kind === 'ratelimit'; }).then(() => run.err.retryAfterMs);
  assert.equal(await run({ 'retry-after': '7' }), 7000);
  assert.equal(await run({ 'retry-after': '0' }, 429), 0);
  const viaReset = await run({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': inSeconds(90) });
  assert.ok(viaReset >= 88_000 && viaReset <= 90_000, `reset dans 90 s : ${viaReset} ms`);
  assert.equal(await run({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': inSeconds(-30) }), 0, 'reset passé : pas d\'attente négative');
  assert.equal(await run({ 'retry-after': '3', 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': inSeconds(90) }), 3000, 'Retry-After prime');
  assert.equal(await run({ 'x-ratelimit-remaining': '0' }), undefined, 'aucune date de reprise : le moteur applique RATELIMIT_MIN_WAIT_MS');
  assert.equal(await run({ 'x-ratelimit-remaining': '12', 'x-ratelimit-reset': inSeconds(900) }, 429), undefined, 'limite non atteinte : reset ignoré');
});

test('SyncError : kind validé, retryAfterMs optionnel', () => {
  assert.throws(() => new SyncError('inconnu', 'x'), TypeError);
  const e = new SyncError('server', 'msg');
  assert.equal(e.name, 'SyncError');
  assert.equal(e.retryAfterMs, undefined);
  assert.ok(e instanceof Error);
  assert.equal(new SyncError('ratelimit', 'x', { retryAfterMs: 1500 }).retryAfterMs, 1500);
  assert.equal(new SyncError('ratelimit', 'x', { retryAfterMs: -5 }).retryAfterMs, 0);
});

