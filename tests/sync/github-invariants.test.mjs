// tests/sync/github-invariants.test.mjs — invariants du § 3.9 sur le fournisseur GitHub : n° 8 (le jeton n'apparaît dans aucun message d'erreur, aucune URL,
// aucune sortie) et n° 12 (api.github.com, Authorization et Bearer n'existent que dans src/sync/providers/github.js).
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGithubProvider } from '../../src/sync/providers/github.js';
import { createFakeGithub, FAKE_TOKEN } from './fake-github.mjs';
import { createFakeFetch } from './helpers.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CONN = { repo: 'octo/prive', token: FAKE_TOKEN };

globalThis.fetch = () => { throw new Error('appel réseau réel interdit dans les tests'); }; // aucun réseau

const answer = (reply) => {
  const fetch = createFakeFetch([{ url: /.*/, reply }]);
  return { p: createGithubProvider(CONN, { fetch, label: 'dev-1' }), fetch };
};
const OPS = { check: (p) => p.check(), pull: (p) => p.pull(null), push: (p) => p.push('{}', { sha: 's1' }) };
// Les réponses d'échec du § 3.8 (même table que github.test.mjs, réduite aux réponses).
const FAILURES = [
  { status: 401 }, { status: 403 }, { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1' } }, { status: 429, headers: { 'retry-after': '5' } },
  { status: 404 }, { status: 409 }, { status: 422, json: { message: '"sha" wasn\'t supplied' } }, { status: 422 }, { status: 500 }, { status: 502, text: '<html></html>' },
  { status: 418 }, { error: new TypeError('Failed to fetch') },
];

// ---- départ de page (§ 5.3) : l'envoi demandé en keepalive part avec `keepalive: true`, les autres requêtes jamais ----
test('push : `{ keepalive: true }` est transmis à fetch, et seulement à l\'écriture demandée', async () => {
  const { fetch, conn } = createFakeGithub();
  const p = createGithubProvider(conn, { fetch });
  await p.pull(null);
  const first = await p.push('{}\n', null);
  await p.push('{"a":1}\n', first.rev, { keepalive: true });
  await p.push('{"a":2}\n', (await p.pull(null)).rev, {});
  const flags = fetch.calls.map((c) => [c.method, c.init.keepalive === true]);
  assert.deepEqual(flags, [['GET', false], ['PUT', false], ['PUT', true], ['GET', false], ['PUT', false]]);
});

// ---- invariant 8 : le jeton n'apparaît dans aucune sortie ----
const CONSOLE_METHODS = ['log', 'info', 'warn', 'error', 'debug', 'trace', 'dir'];
const dump = (e) => JSON.stringify([e.name, e.message, e.stack, e.kind, e.retryAfterMs, Object.fromEntries(Object.getOwnPropertyNames(e).map((k) => [k, String(e[k])])), e.cause === undefined ? null : String(e.cause)]);

test('invariant 8 : le jeton n\'est dans aucun message d\'erreur, aucune URL, aucune sortie console, même si le serveur ou fetch le répètent', async () => {
  const spies = CONSOLE_METHODS.map((m) => mock.method(console, m, () => {}));
  try {
    const echoes = [
      ...FAILURES.map((reply) => ({ ...reply, json: reply.json ?? { message: `Bad credentials ${FAKE_TOKEN}` } })),
      { error: new Error(`getaddrinfo failed (Authorization: Bearer ${FAKE_TOKEN})`) },
      { status: 500, text: `Authorization: Bearer ${FAKE_TOKEN}` },
    ];
    const seen = [];
    for (const reply of echoes) {
      for (const run of Object.values(OPS)) {
        const { p, fetch } = answer(reply);
        const err = await run(p).then(() => null, (e) => e);
        if (err) seen.push(dump(err));
        for (const c of fetch.calls) seen.push(c.url, String(c.body ?? ''));
      }
    }
    const ok = createFakeGithub();
    const p = createGithubProvider(ok.conn, { fetch: ok.fetch, label: 'dev-1' });
    seen.push(JSON.stringify([await p.check(), await p.pull(null), await p.push('{}', null), await p.pull(null)]), String(ok.state.file.message));
    for (const c of ok.fetch.calls) seen.push(c.url, String(c.body ?? ''));
    try { createGithubProvider({ repo: 'mauvais', token: FAKE_TOKEN }); } catch (e) { seen.push(dump(e)); }
    assert.ok(seen.length > 100, 'le contrôle a bien examiné les sorties');
    const b64 = Buffer.from(FAKE_TOKEN).toString('base64');
    assert.deepEqual(seen.filter((s) => s.includes(FAKE_TOKEN) || s.includes(b64) || s.includes(encodeURIComponent(FAKE_TOKEN))), []);
    assert.deepEqual(spies.map((s) => s.mock.callCount()), CONSOLE_METHODS.map(() => 0), 'aucun console.*');
  } finally { spies.forEach((s) => s.mock.restore()); }
});

test('invariant 8 : le jeton ne part que dans l\'en-tête d\'autorisation (jamais dans l\'URL ni le corps)', async () => {
  const gh = createFakeGithub();
  const p = createGithubProvider(gh.conn, { fetch: gh.fetch, label: 'dev-1' });
  await p.check(); await p.pull(null); await p.push('{}', null);
  for (const c of gh.fetch.calls) {
    assert.equal(c.url.includes(FAKE_TOKEN), false);
    assert.equal(String(c.body ?? '').includes(FAKE_TOKEN), false);
    assert.equal(Object.entries(c.rawHeaders).filter(([, v]) => String(v).includes(FAKE_TOKEN)).length, 1);
  }
});

// ---- invariant 12 : GitHub confiné à providers/github.js ----
const GITHUB_TERMS = /api\.github\.com|Authorization|Bearer/;
async function filesUnder(dir, out = []) {
  for (const e of await readdir(join(ROOT, dir), { withFileTypes: true })) {
    if (e.isDirectory()) await filesUnder(posix.join(dir, e.name), out);
    else out.push(posix.join(dir, e.name));
  }
  return out;
}

test('invariant 12 : api.github.com, Authorization et Bearer n\'apparaissent que dans src/sync/providers/github.js', async () => {
  const files = await filesUnder('src');
  assert.ok(files.length > 50 && files.includes('src/sync/providers/github.js'));
  const hits = [];
  for (const f of files) if (GITHUB_TERMS.test(await readFile(join(ROOT, f), 'utf8'))) hits.push(f);
  assert.deepEqual(hits, ['src/sync/providers/github.js']);
});

test('invariant 12 : le contrôle repère chaque terme', () => {
  for (const s of ['https://api.github.com/x', 'headers.Authorization', 'Bearer abc']) assert.ok(GITHUB_TERMS.test(s), s);
  for (const s of ['github', 'authorisation', 'porteur']) assert.ok(!GITHUB_TERMS.test(s), s);
});
