// tests/sync/history-provider.test.mjs — lecture de l'historique par le fournisseur GitHub : liste paginée des commits du fichier, lecture d'une version, validation, erreurs.
// Faux GitHub avec journal de commits (fake-github.mjs) ; aucun réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HISTORY_PAGE_SIZE } from '../../src/sync/config.js';
import { SyncError } from '../../src/sync/errors.js';
import { createGithubProvider } from '../../src/sync/providers/github.js';
import { FAKE_REPO, FAKE_TOKEN, commitSha, createFakeGithub } from './fake-github.mjs';
import { createFakeFetch } from './helpers.mjs';

globalThis.fetch = () => { throw new Error('appel réseau réel interdit dans les tests'); };

const setup = (options) => {
  const gh = createFakeGithub(options);
  return { gh, p: createGithubProvider(gh.conn, { fetch: gh.fetch, label: 'dev-1' }) };
};
/** `n` envois à la suite (textes `v1`…`vn`). */
async function pushN(p, n, { bigAt = 0 } = {}) {
  let rev = null;
  for (let i = 1; i <= n; i += 1) ({ rev } = await p.push(i === bigAt ? `{"big":"${'x'.repeat(1_100_000)}"}` : `v${i}`, rev, { message: `Envoi ${i}` }));
}
const urls = (fetch) => fetch.calls.map((c) => `${c.method} ${c.url.replace(`https://api.github.com/repos/${FAKE_REPO}`, '')}`);

test('history : une requête, le chemin du fichier, la page et la taille de page ; entrées du plus récent au plus ancien', async () => {
  const { gh, p } = setup();
  await pushN(p, 3);
  gh.fetch.calls.length = 0;
  const { entries, hasMore } = await p.history({ page: 1 });
  assert.deepEqual(urls(gh.fetch), [`GET /commits?path=nutricible-sync.json&per_page=${HISTORY_PAGE_SIZE}&page=1`]);
  assert.equal(gh.fetch.calls[0].headers.authorization, `Bearer ${FAKE_TOKEN}`);
  assert.deepEqual(entries.map((e) => e.id), [commitSha(3), commitSha(2), commitSha(1)]);
  assert.deepEqual(entries.map((e) => e.message), ['Envoi 3\n\nAppareil : dev-1', 'Envoi 2\n\nAppareil : dev-1', 'Envoi 1\n\nAppareil : dev-1']);
  assert.deepEqual(entries.map((e) => e.at), gh.state.log.map((c) => c.at).reverse());
  assert.equal(hasMore, false);
});

test('history : dépôt vide (409) → liste vide, hasMore faux', async () => {
  const { gh, p } = setup();
  assert.deepEqual(await p.history({ page: 1 }), { entries: [], hasMore: false });
  assert.equal(gh.fetch.calls.length, 1);
});

test('history : page 1 pleine (50) puis page 2 vide', async () => {
  const { p } = setup();
  await pushN(p, HISTORY_PAGE_SIZE);
  const first = await p.history({ page: 1 });
  assert.equal(first.entries.length, HISTORY_PAGE_SIZE);
  assert.equal(first.hasMore, true);
  assert.deepEqual(await p.history({ page: 2 }), { entries: [], hasMore: false });
});

test('history : un élément au sha ou à la date invalides est ignoré, hasMore compte les éléments reçus', async () => {
  const good = (n) => ({ sha: commitSha(n), commit: { message: `m${n}`, author: { date: '2026-12-01T10:00:00Z' } } });
  const list = [good(3), { sha: 'xyz', commit: { message: 'sha invalide', author: { date: '2026-12-01T10:00:00Z' } } }, { sha: commitSha(2), commit: { message: 'date invalide', author: { date: 'hier' } } }, { sha: commitSha(9), commit: {} }, { sha: commitSha(10).toUpperCase(), commit: { message: 'majuscules', author: { date: '2026-12-01T10:00:00Z' } } }];
  const fetch = createFakeFetch([{ url: /.*/, reply: { json: list } }]);
  const p = createGithubProvider({ repo: FAKE_REPO, token: FAKE_TOKEN }, { fetch });
  const res = await p.history({ page: 1, perPage: 5 });
  assert.deepEqual(res.entries, [{ id: commitSha(3), at: Date.parse('2026-12-01T10:00:00Z'), message: 'm3' }]);
  assert.equal(res.hasMore, true, '5 éléments reçus pour 5 demandés, même si 4 sont ignorés');
});

test('history : une réponse qui n\'est pas une liste est une erreur « server »', async () => {
  const fetch = createFakeFetch([{ url: /.*/, reply: { json: { message: 'autre chose' } } }]);
  const p = createGithubProvider({ repo: FAKE_REPO, token: FAKE_TOKEN }, { fetch });
  await assert.rejects(p.history({ page: 1 }), (e) => e instanceof SyncError && e.kind === 'server');
});

test('history : page et perPage invalides → TypeError, aucune requête', async () => {
  const { gh, p } = setup();
  for (const args of [{ page: 0 }, { page: -1 }, { page: 1.5 }, { page: '2' }, { page: NaN }, { page: 1, perPage: 0 }, { page: 1, perPage: 101 }, { page: 1, perPage: 2.5 }]) await assert.rejects(p.history(args), TypeError, JSON.stringify(args));
  assert.equal(gh.fetch.calls.length, 0);
  assert.equal((await p.history({ page: 1, perPage: 100 })).hasMore, false, '100 est la taille de page maximale');
});

test('readVersion : une requête avec ?ref=<sha> ; texte de ce commit, pas du fichier courant', async () => {
  const { gh, p } = setup();
  await pushN(p, 3);
  gh.fetch.calls.length = 0;
  assert.deepEqual(await p.readVersion(commitSha(1)), { text: 'v1' });
  assert.deepEqual(urls(gh.fetch), [`GET /contents/nutricible-sync.json?ref=${commitSha(1)}`]);
  assert.equal((await p.pull(null)).text, 'v3');
});

test('invariant 7 : un sha invalide ne part jamais en requête (xyz, 39 ou 41 caractères, majuscules, injection de chemin)', async () => {
  const { gh, p } = setup();
  await pushN(p, 1);
  gh.fetch.calls.length = 0;
  for (const id of ['xyz', 'a'.repeat(39), 'a'.repeat(41), 'A'.repeat(40), `${'a'.repeat(39)}/`, `${'a'.repeat(39)}&x`, '../x', '', null, undefined, 42]) await assert.rejects(p.readVersion(id), TypeError, String(id));
  assert.equal(gh.fetch.calls.length, 0);
  assert.ok(gh.fetch.calls.every((c) => !c.url.includes(FAKE_TOKEN)));
});

test('readVersion : version inconnue → notfound ; version de plus de 1 Mo relue en raw, même texte', async () => {
  const { gh, p } = setup();
  await pushN(p, 2, { bigAt: 1 });
  await assert.rejects(p.readVersion('f'.repeat(40)), (e) => e instanceof SyncError && e.kind === 'notfound');
  gh.fetch.calls.length = 0;
  const { text } = await p.readVersion(commitSha(1));
  assert.equal(text, gh.state.log[0].text);
  assert.ok(text.length > 1_000_000);
  assert.deepEqual(urls(gh.fetch), [`GET /contents/nutricible-sync.json?ref=${commitSha(1)}`, `GET /contents/nutricible-sync.json?ref=${commitSha(1)}`]);
  assert.equal(gh.fetch.calls[1].headers.accept, 'application/vnd.github.raw+json', 'la relecture brute garde le ref');
});

test('readVersion : un chemin qui n\'est pas un fichier → format ; un encodage inconnu → format', async () => {
  const sha = commitSha(1);
  for (const json of [[], { sha: 'x', encoding: 'utf-16', content: 'abc' }, { encoding: 'base64', content: 'YQ==' }]) {
    const fetch = createFakeFetch([{ url: /.*/, reply: { json } }]);
    const p = createGithubProvider({ repo: FAKE_REPO, token: FAKE_TOKEN }, { fetch });
    await assert.rejects(p.readVersion(sha), (e) => e instanceof SyncError && e.kind === 'format', JSON.stringify(json));
  }
});

// ---- erreurs : une ligne de la correspondance par opération, jamais le jeton ni l'URL dans le message ----
const MAPPING = [
  ['401', { status: 401 }, 'auth'],
  ['403 limite de débit', { status: 403, headers: { 'x-ratelimit-remaining': '0' } }, 'ratelimit'],
  ['429', { status: 429 }, 'ratelimit'],
  ['404', { status: 404 }, 'notfound'],
  ['500', { status: 500 }, 'server'],
  ['503', { status: 503 }, 'server'],
  ['échec de fetch', { error: new TypeError(`Failed to fetch https://api.github.com/repos/${FAKE_REPO} ${FAKE_TOKEN}`) }, 'network'],
];
const OPS = { history: (p) => p.history({ page: 1 }), readVersion: (p) => p.readVersion(commitSha(1)) };
for (const [op, run] of Object.entries(OPS)) {
  for (const [title, reply, kind] of MAPPING) {
    test(`${op} : ${title} → ${kind}, sans jeton ni URL dans le message`, async () => {
      const fetch = createFakeFetch([{ url: /.*/, reply }]);
      const p = createGithubProvider({ repo: FAKE_REPO, token: FAKE_TOKEN }, { fetch });
      await assert.rejects(run(p), (e) => {
        assert.ok(e instanceof SyncError);
        assert.equal(e.kind, kind);
        assert.ok(!e.message.includes(FAKE_TOKEN) && !e.message.includes('api.github.com') && !e.message.includes(FAKE_REPO), e.message);
        return true;
      });
    });
  }
}
