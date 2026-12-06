// tests/sync/github.test.mjs — fournisseur GitHub (lot 2) avec un faux `fetch` : correspondance d'erreurs (§ 3.8), lectures et écritures, base64 UTF-8,
// repli brut au-delà de 1 Mo, délai, en-têtes exacts, dépôt public. Les erreurs (§ 3.8) sont dans github-errors.test.mjs, les invariants 8 et 12 dans github-invariants.test.mjs.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { createGithubProvider, fromBase64, toBase64 } from '../../src/sync/providers/github.js';
import { REQUEST_TIMEOUT_MS } from '../../src/sync/config.js';
import { SyncError } from '../../src/sync/errors.js';
import { createFakeGithub, FAKE_REPO, FAKE_TOKEN } from './fake-github.mjs';
import { createFakeFetch } from './helpers.mjs';

const API = `https://api.github.com/repos/${FAKE_REPO}`;
const FILE_URL = `${API}/contents/nutricible-sync.json`;
const CONN = { repo: FAKE_REPO, token: FAKE_TOKEN };
const HEADERS = { Authorization: `Bearer ${FAKE_TOKEN}`, 'X-GitHub-Api-Version': '2022-11-28', Accept: 'application/vnd.github+json' };

// Aucun appel réseau réel : tout `fetch` global est refusé ; les fournisseurs reçoivent le leur.
globalThis.fetch = () => { throw new Error('appel réseau réel interdit dans les tests'); };

const provider = (replies, deps = {}) => {
  const fetch = createFakeFetch(replies);
  return { p: createGithubProvider(CONN, { fetch, label: 'dev-1', ...deps }), fetch };
};
const answer = (reply) => provider([{ url: /.*/, reply }]);
const isSync = (kind) => (e) => e instanceof SyncError && e.kind === kind;

// ---- check ----
test('check : GET /repos/{repo}, isPrivate vrai seulement si private === true', async () => {
  for (const [private_, expected] of [[true, true], [false, false], ['true', false], [undefined, false], [null, false]]) {
    const { p, fetch } = answer({ json: { full_name: FAKE_REPO, private: private_ } });
    assert.deepEqual(await p.check(), { ok: true, isPrivate: expected }, `private = ${JSON.stringify(private_)}`);
    assert.equal(fetch.calls[0].url, API);
  }
});

test('dépôt public : check signale isPrivate faux (le moteur n\'écrit alors rien, § 3.9 n° 9)', async () => {
  const gh = createFakeGithub({ isPrivate: false });
  assert.equal((await createGithubProvider(gh.conn, { fetch: gh.fetch }).check()).isPrivate, false);
});

test('check : corps illisible → server', async () => {
  await assert.rejects(answer({ text: '<html>proxy</html>' }).p.check(), isSync('server'));
});

// ---- pull ----
test('pull : 404 → empty, 304 → unchanged, 200 → ok avec { sha, etag }', async () => {
  assert.deepEqual(await answer({ status: 404 }).p.pull(null), { status: 'empty' });
  assert.deepEqual(await answer({ status: 304, headers: { etag: '"e1"' } }).p.pull({ sha: 's', etag: '"e1"' }), { status: 'unchanged' });
  const text = '{"x":1}\n';
  const ok = await answer({ headers: { etag: '"e2"' }, json: { type: 'file', sha: 'abc', encoding: 'base64', content: Buffer.from(text).toString('base64') } }).p.pull(null);
  assert.deepEqual(ok, { status: 'ok', text, rev: { sha: 'abc', etag: '"e2"' } });
});

test('pull : ETag illisible → rev.etag null ; contenu base64 coupé en lignes de 60 caractères accepté', async () => {
  const text = 'a'.repeat(500);
  const wrapped = Buffer.from(text).toString('base64').replace(/(.{60})/g, '$1\n');
  const ok = await answer({ json: { sha: 'abc', encoding: 'base64', content: wrapped } }).p.pull(null);
  assert.equal(ok.text, text);
  assert.equal(ok.rev.etag, null);
});

test('pull : If-None-Match seulement si la révision porte un ETag', async () => {
  const { p, fetch } = answer({ status: 404 });
  await p.pull(null);
  await p.pull({ sha: 's1', etag: null });
  await p.pull({ sha: 's1', etag: '"e1"' });
  assert.deepEqual(fetch.calls.map((c) => c.headers['if-none-match']), [undefined, undefined, '"e1"']);
});

test('pull : le chemin désigne un dossier ou une réponse inattendue → format', async () => {
  await assert.rejects(answer({ json: [{ name: 'a' }] }).p.pull(null), isSync('format'));
  await assert.rejects(answer({ json: { encoding: 'base64', content: 'e30=' } }).p.pull(null), isSync('format'), 'sans sha');
  await assert.rejects(answer({ json: { sha: 's', encoding: 'utf-16', content: 'x' } }).p.pull(null), isSync('format'));
});

test('pull : fichier de plus de 1 Mo (encoding none) → relecture brute, sha et ETag de la première réponse', async () => {
  const text = `${'ligne accentuée é « » 🥗\n'.repeat(60_000)}fin`;
  assert.ok(Buffer.byteLength(text) > 1_000_000);
  const gh = createFakeGithub();
  const { p, fetch } = { p: createGithubProvider(gh.conn, { fetch: gh.fetch, label: 'dev-1' }), fetch: gh.fetch };
  const { rev } = await p.push(text, null);
  const read = await p.pull(null);
  assert.equal(read.status, 'ok');
  assert.equal(read.text, text);
  assert.deepEqual(read.rev, { sha: rev.sha, etag: `"etag-${rev.sha}"` });
  const gets = fetch.calls.filter((c) => c.method === 'GET' && c.url === FILE_URL);
  assert.equal(gets.length, 2, 'une lecture JSON puis une lecture brute');
  assert.equal(gets[1].rawHeaders.Accept, 'application/vnd.github.raw+json');
  assert.equal(gets[1].headers['if-none-match'], undefined);
  assert.deepEqual(await p.pull(read.rev), { status: 'unchanged' });
});

// ---- push ----
test('push : PUT avec sha quand une révision est connue, sans sha pour une création', async () => {
  const { p, fetch } = answer({ status: 201, headers: { etag: '"e9"' }, json: { content: { sha: 'new1' }, commit: {} } });
  const b64 = toBase64('{"a":"é"}\n');
  assert.deepEqual(await p.push('{"a":"é"}\n', null), { rev: { sha: 'new1', etag: '"e9"' } });
  await p.push('{"a":"é"}\n', { sha: 'old1', etag: '"e1"' });
  const [create, update] = fetch.calls.map((c) => ({ method: c.method, url: c.url, body: JSON.parse(c.body) }));
  assert.deepEqual(create, { method: 'PUT', url: FILE_URL, body: { message: 'sync dev-1', content: b64 } });
  assert.equal('sha' in create.body, false);
  assert.deepEqual(update.body, { message: 'sync dev-1', content: b64, sha: 'old1' });
});

test('push : message de commit « sync <label> » (« sync » seul sans label) ; ETag illisible → null', async () => {
  const reply = { json: { content: { sha: 'n' } } };
  const labelled = answer(reply);
  assert.deepEqual(await labelled.p.push('x', null), { rev: { sha: 'n', etag: null } });
  assert.equal(JSON.parse(labelled.fetch.calls[0].body).message, 'sync dev-1');
  const bare = provider([{ url: /.*/, reply }], { label: undefined });
  await bare.p.push('x', null);
  assert.equal(JSON.parse(bare.fetch.calls[0].body).message, 'sync');
});

test('push : réponse sans révision ou illisible → server', async () => {
  await assert.rejects(answer({ json: { commit: {} } }).p.push('x', null), isSync('server'));
  await assert.rejects(answer({ text: 'ok' }).p.push('x', null), isSync('server'));
});

// ---- base64 UTF-8 ----
const SAMPLES = ['', 'a', 'Pâtes à la crème « fraîche » — œuf, café', 'emoji 🥗🍝 et 𝒳 (hors plan de base)', 'ligne 1\nligne 2\r\n\ttabulation', 'x'.repeat(100_001), 'é🥗'.repeat(40_000)];
test('base64 UTF-8 : aller-retour identique à Buffer, y compris au-delà d\'une tranche de 32 Ko', () => {
  for (const s of SAMPLES) {
    assert.equal(toBase64(s), Buffer.from(s, 'utf8').toString('base64'), s.slice(0, 20));
    assert.equal(fromBase64(toBase64(s)), s);
  }
});

test('aller-retour par le fournisseur : accents, « », emoji identiques après push puis pull', async () => {
  const gh = createFakeGithub();
  const p = createGithubProvider(gh.conn, { fetch: gh.fetch, label: 'dev-1' });
  let rev = null;
  for (const s of SAMPLES.slice(1, 5)) {
    await p.push(s, rev);
    assert.equal(gh.state.file.text, s, 'ce que GitHub reçoit');
    const read = await p.pull(null);
    assert.equal(read.text, s, 'ce que le fournisseur relit');
    rev = read.rev;
  }
});

// ---- requête : en-têtes, délai ----
test('requêtes : URL, méthode, en-têtes exacts et cache no-store', async () => {
  const gh = createFakeGithub();
  const p = createGithubProvider(gh.conn, { fetch: gh.fetch, label: 'dev-1' });
  await p.check();
  const first = await p.pull(null); // 404 : fichier absent
  assert.equal(first.status, 'empty');
  const { rev } = await p.push('{}', null);
  const read = await p.pull(null);
  await p.pull(read.rev);
  assert.ok(rev);
  const [check, pullEmpty, put, pull, pullCond] = gh.fetch.calls;
  assert.deepEqual([check.method, check.url, check.rawHeaders], ['GET', API, HEADERS]);
  assert.deepEqual([pullEmpty.method, pullEmpty.url, pullEmpty.rawHeaders], ['GET', FILE_URL, HEADERS]);
  assert.deepEqual([put.method, put.url, put.rawHeaders], ['PUT', FILE_URL, { ...HEADERS, 'Content-Type': 'application/json' }]);
  assert.deepEqual(pull.rawHeaders, HEADERS);
  assert.deepEqual(pullCond.rawHeaders, { ...HEADERS, 'If-None-Match': read.rev.etag });
  for (const c of gh.fetch.calls) {
    assert.equal(c.init.cache, 'no-store');
    assert.ok(c.init.signal instanceof AbortSignal);
  }
});

test('fetch par défaut : globalThis.fetch au moment de la création', async () => {
  const gh = createFakeGithub();
  const saved = globalThis.fetch;
  globalThis.fetch = gh.fetch;
  try {
    const p = createGithubProvider(gh.conn);
    assert.equal((await p.check()).isPrivate, true);
    assert.equal(gh.fetch.calls.length, 1);
  } finally { globalThis.fetch = saved; }
});

test('délai : la requête est interrompue à REQUEST_TIMEOUT_MS (15 000 ms) et donne network', async () => {
  assert.equal(REQUEST_TIMEOUT_MS, 15_000);
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    for (const hang of [{ hang: true }, { hangBody: true }]) { // jamais de réponse ; ou en-têtes reçus mais corps jamais lu
      const { p, fetch } = answer(hang);
      const outcome = assert.rejects(p.pull(null), isSync('network'));
      const { signal } = fetch.calls[0].init;
      await new Promise((resolve) => setImmediate(resolve)); // laisse la requête atteindre l'attente de la réponse ou du corps
      mock.timers.tick(REQUEST_TIMEOUT_MS - 1);
      assert.equal(signal.aborted, false, 'pas encore');
      mock.timers.tick(1);
      assert.equal(signal.aborted, true);
      await outcome;
    }
  } finally { mock.timers.reset(); }
});

test('délai : le minuteur est annulé après une réponse (rien n\'est interrompu ensuite)', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { p, fetch } = answer({ json: { private: true } });
    await p.check();
    mock.timers.tick(REQUEST_TIMEOUT_MS * 2);
    assert.equal(fetch.calls[0].init.signal.aborted, false);
  } finally { mock.timers.reset(); }
});

test('construction : dépôt ou jeton invalide → erreur claire, sans le jeton', () => {
  for (const repo of ['', 'sans-barre', 'a/b/c', 'a b/c', undefined, 42]) {
    assert.throws(() => createGithubProvider({ repo, token: FAKE_TOKEN }, { fetch: () => {} }), (e) => e instanceof TypeError && /propriétaire\/dépôt/.test(e.message) && !e.message.includes(FAKE_TOKEN), String(repo));
  }
  for (const token of ['', undefined, null, 7]) assert.throws(() => createGithubProvider({ repo: FAKE_REPO, token }, { fetch: () => {} }), (e) => e instanceof TypeError && /token/.test(e.message));
});
