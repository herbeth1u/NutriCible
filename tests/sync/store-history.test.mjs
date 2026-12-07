// tests/sync/store-history.test.mjs — historique de la synchronisation dans le store : disponibilité, liste paginée, aperçu, restauration, erreurs, plafond de requêtes.
// Le store est importé avec un stockage factice et un fournisseur en mémoire (ou GitHub à faux `fetch`) ; minuteurs simulés, aucun réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { memory, boot, mealDef, setConn, setup } from './store-harness.mjs';
import { DATA_FORMAT } from './engine-helpers.mjs';
import { createFakeGithub } from './fake-github.mjs';
import { createMemoryProvider, live, t } from './helpers.mjs';
import { addVersion, ALL, ops, start } from './store-history-helpers.mjs';
import { createGithubProvider } from '../../src/sync/providers/github.js';
import { parseCommitMessage } from '../../src/sync/history.js';
import { statusMessage } from '../../src/sync/messages.js';
import { plain } from '../../src/store/state.js';

globalThis.fetch = async () => { throw new Error('aucune requête réseau attendue dans ce test'); };
const FAR = 4_000_000_000_000;
const BLOCKED_TEXT = "Cette version a été écrite par une version plus récente de NutriCible : mets l'application à jour pour la restaurer.";

// ------------------------------------------------------------------ disponibilité
test('aucune synchro configurée : off, aucune requête', async () => {
  memory.clear();
  const S = await boot();
  const { provider, deps, settle } = setup();
  S.startSync(deps);
  await settle(60_000);
  assert.deepEqual(S.historyAvailable(), { ok: false, reason: 'off' });
  for (const res of [await S.loadHistory({ page: 1 }), await S.previewVersion('a'.repeat(40)), await S.restoreVersion('a'.repeat(40), ['plan'])]) {
    assert.equal(res.ok, false);
    assert.equal(res.kind, 'off');
    assert.match(res.message, /pas configurée/);
  }
  assert.equal(provider.calls.length, 0);
  S.stopSync();
});

test('un autre onglet synchronise : otherTab, aucune requête', async () => {
  memory.clear();
  const S = await boot();
  setConn();
  const locks = { request(name, a, b) { return a?.ifAvailable ? Promise.resolve(b(null)) : new Promise(() => {}); } }; // le verrou est pris ailleurs
  const { provider, deps, settle } = setup({ locks });
  S.startSync(deps);
  await settle();
  assert.equal(S.state.sync.otherTab, true);
  assert.deepEqual(S.historyAvailable(), { ok: false, reason: 'otherTab' });
  const res = await S.loadHistory({ page: 1 });
  assert.deepEqual([res.ok, res.kind], [false, 'otherTab']);
  assert.equal(provider.calls.length, 0);
  S.stopSync();
});

test('fournisseur sans history : unsupported, et le reste de la synchronisation fonctionne (invariant 9)', async () => {
  const { S, provider, change } = await start({ provider: createMemoryProvider({ history: false }) });
  assert.deepEqual(S.historyAvailable(), { ok: false, reason: 'unsupported' });
  assert.equal((await S.loadHistory({ page: 1 })).kind, 'unsupported');
  const before = ops(provider, 'push');
  await change(() => S.saveMeal(mealDef(S, 'Repas sans historique')));
  assert.equal(ops(provider, 'push'), before + 1, 'la synchro envoie toujours');
  assert.equal(S.state.sync.status, 'idle');
  S.stopSync();
});

test('avec un fournisseur qui a l\'historique : ok', async () => {
  const { S } = await start();
  assert.deepEqual(S.historyAvailable(), { ok: true });
  S.stopSync();
});

// ------------------------------------------------------------------ liste
test('loadHistory : les versions du plus récent au plus ancien, avec leur message de commit', async () => {
  const { S, change } = await start();
  await change(() => S.saveMeal(mealDef(S, 'Repas A')));
  await change(() => S.saveMeal(mealDef(S, 'Repas B')));
  const res = await S.loadHistory({ page: 1 });
  assert.equal(res.ok, true);
  assert.equal(res.hasMore, false);
  assert.deepEqual(res.entries.map((e) => parseCommitMessage(e.message).subject), ['Repas perso ajouté : Repas B', 'Repas perso ajouté : Repas A', 'Premier envoi des données']);
  assert.ok(res.entries.every((e) => /^[0-9a-f]{40}$/.test(e.id) && Number.isFinite(e.at)));
  assert.equal((await S.loadHistory()).entries.length, 3, 'la page par défaut est la première');
  S.stopSync();
});

test('loadHistory : 50 par page, hasMore tant que la page est pleine ; page invalide → invalid, sans requête', async () => {
  const { S, provider } = await start();
  for (let i = 0; i < 60; i += 1) addVersion(provider, {}, { message: `Version ${i}` });
  const first = await S.loadHistory({ page: 1 });
  assert.equal(first.entries.length, 50);
  assert.equal(first.hasMore, true);
  const second = await S.loadHistory({ page: 2 });
  assert.equal(second.entries.length, 11, '60 fabriquées et l\'envoi initial');
  assert.equal(second.hasMore, false);
  const calls = ops(provider, 'history');
  for (const page of [0, -1, 1.5, '2', NaN]) {
    const res = await S.loadHistory({ page });
    assert.deepEqual([res.ok, res.kind], [false, 'invalid'], String(page));
  }
  assert.equal(ops(provider, 'history'), calls);
  S.stopSync();
});

// ------------------------------------------------------------------ erreurs
test('erreurs de lecture : auth, ratelimit, notfound, server, network ; texte prévu, rien ne change', async () => {
  const { S, provider, timers, change, entries } = await start();
  await change(() => S.saveMeal(mealDef(S, 'Repas A')));
  const [last] = await entries();
  const before = JSON.stringify(plain(S.state.user));
  for (const kind of ['auth', 'ratelimit', 'notfound', 'server', 'network']) {
    await timers.advance(61_000); // le plafond de 20 requêtes par minute : un créneau libre à chaque tour
    provider.failNext('history', kind);
    const res = await S.loadHistory({ page: 1 });
    assert.deepEqual([res.ok, res.kind], [false, kind]);
    assert.equal(res.message, statusMessage(kind), kind);
    provider.failNext('readVersion', kind);
    const prev = await S.previewVersion(last.id);
    assert.deepEqual([prev.ok, prev.kind], [false, kind]);
    provider.failNext('readVersion', kind);
    const rest = await S.restoreVersion(last.id, ['meals']);
    assert.deepEqual([rest.ok, rest.kind], [false, kind]);
  }
  assert.equal(JSON.stringify(plain(S.state.user)), before, 'une lecture en échec ne modifie rien');
  assert.equal(S.state.sync.status, 'idle', 'la machine d\'états du moteur n\'est pas touchée');
  S.stopSync();
});

test('erreurs GitHub : 401, 403 limite, 404, 5xx, réseau → auth, ratelimit, notfound, server, network, sans jeton ni URL', async () => {
  memory.clear();
  const S = await boot();
  const gh = createFakeGithub();
  setConn({ provider: 'github', ...gh.conn });
  let broken = null;
  const fetch = async (url, init) => {
    if (broken && /\/commits\?|ref=/.test(url)) { if (broken.error) throw broken.error; return new Response('{}', { status: broken.status, headers: broken.headers }); }
    return gh.fetch(url, init);
  };
  const env = setup({ provider: createGithubProvider(gh.conn, { fetch, label: 'dev-1' }) });
  S.startSync(env.deps);
  await env.settle();
  const SHA = 'a'.repeat(40);
  const cases = [
    [{ status: 401 }, 'auth'], [{ status: 403, headers: { 'x-ratelimit-remaining': '0' } }, 'ratelimit'], [{ status: 404 }, 'notfound'],
    [{ status: 500 }, 'server'], [{ status: 503 }, 'server'], [{ error: new TypeError(`Failed ${gh.conn.token} https://api.github.com/x`) }, 'network'],
  ];
  for (const [fault, kind] of cases) {
    await env.timers.advance(61_000); // le plafond de 20 requêtes par minute : un créneau libre à chaque tour
    broken = fault;
    for (const res of [await S.loadHistory({ page: 1 }), await S.previewVersion(SHA), await S.restoreVersion(SHA, ['plan'])]) {
      assert.deepEqual([res.ok, res.kind], [false, kind]);
      const shown = JSON.stringify(res);
      assert.ok(!shown.includes(gh.conn.token) && !shown.includes('api.github.com') && !shown.includes(gh.conn.repo), shown);
    }
  }
  broken = null;
  assert.equal((await S.loadHistory({ page: 1 })).ok, true, 'puis la lecture repasse');
  S.stopSync();
});

// ------------------------------------------------------------------ plafond de requêtes (invariant 6)
test('invariant 6 : 30 lectures d\'historique en une minute, cycles compris, jamais plus de 20 requêtes sur 60 s glissantes', async () => {
  const { S, provider, timers, change } = await start();
  const times = [];
  for (const op of ['check', 'pull', 'push', 'history', 'readVersion']) {
    const original = provider[op];
    provider[op] = (...args) => { times.push(timers.now()); return original.apply(provider, args); };
  }
  await change(() => S.saveMeal(mealDef(S, 'Repas pendant la lecture')));
  const pending = Array.from({ length: 30 }, () => S.loadHistory({ page: 1 }));
  await timers.advance(40_000);
  await change(() => S.saveMeal(mealDef(S, 'Autre repas pendant la lecture')));
  await timers.advance(240_000);
  const results = await Promise.all(pending);
  assert.ok(results.every((r) => r.ok), 'toutes les lectures aboutissent, en attendant leur créneau');
  assert.ok(times.length >= 33, `${times.length} requêtes`);
  for (const at of times) assert.ok(times.filter((x) => x <= at && x >= at - 60_000).length <= 20, `fenêtre de 60 s se terminant à ${at}`);
  S.stopSync();
});

// ------------------------------------------------------------------ aperçu
test('previewVersion : le résultat de diffCategories sur l\'état courant ; cache des 3 dernières versions', async () => {
  const { S, provider, change, entries } = await start();
  await change(() => S.saveMeal(mealDef(S, 'Repas A')));
  await change(() => S.saveMeal(mealDef(S, 'Repas B')));
  const [b, a] = await entries();
  const prev = await S.previewVersion(a.id);
  assert.equal(prev.ok, true);
  assert.equal(prev.id, a.id);
  assert.deepEqual(prev.categories.map((c) => c.id), ALL);
  const meals = prev.categories.find((c) => c.id === 'meals');
  assert.deepEqual([meals.differs, meals.count], [true, 1], 'restaurer cette version supprimerait Repas B');
  assert.match(meals.lines[0].text, /^Repas perso supprimé : Repas B$/);
  assert.ok(prev.categories.filter((c) => c.id !== 'meals').every((c) => !c.differs));
  assert.equal(ops(provider, 'readVersion'), 1);
  await S.previewVersion(a.id);
  await S.previewVersion(b.id);
  await S.previewVersion(a.id);
  assert.equal(ops(provider, 'readVersion'), 2, 'les versions déjà lues viennent du cache');
  // 4 versions différentes : la plus ancienne sort du cache.
  const extra = ['x', 'y'].map((n) => addVersion(provider, {}, { message: n }));
  for (const id of [extra[0], extra[1]]) await S.previewVersion(id);
  const reads = ops(provider, 'readVersion');
  await S.previewVersion(a.id);
  assert.equal(ops(provider, 'readVersion'), reads, 'a, utilisée plus récemment que b, est restée dans le cache');
  await S.previewVersion(b.id);
  assert.equal(ops(provider, 'readVersion'), reads + 1, 'b, la moins récemment utilisée, en est sortie');
  await S.previewVersion(extra[1]);
  assert.equal(ops(provider, 'readVersion'), reads + 1, 'la dernière lue y est encore');
  S.stopSync();
});

test('previewVersion : un identifiant invalide → invalid, sans requête', async () => {
  const { S, provider } = await start();
  for (const id of ['xyz', 'a'.repeat(39), 'A'.repeat(40), '', null]) assert.deepEqual([(await S.previewVersion(id)).ok, (await S.previewVersion(id)).kind], [false, 'invalid'], String(id));
  assert.equal(ops(provider, 'readVersion'), 0);
  S.stopSync();
});

// ------------------------------------------------------------------ formats
test('fichier illisible → format ; dataFormat ou syncFormat plus récent → blocked (texte du Socle), rien n\'est appliqué', async () => {
  const { S, provider } = await start();
  const state = JSON.stringify(plain(S.state.user));
  const unreadable = addVersion(provider, {}, { text: 'pas du json' });
  const notOurs = addVersion(provider, {}, { text: '{"app":"autre","syncFormat":1,"dataFormat":8,"records":{}}' });
  const newer = addVersion(provider, { profile: live(t(FAR, 0, 'bbbbbbbb'), null) }, { dataFormat: DATA_FORMAT + 1 });
  const syncNewer = addVersion(provider, {}, { text: '{"app":"nutricible","syncFormat":99,"dataFormat":8,"records":{}}' });
  for (const id of [unreadable, notOurs]) for (const res of [await S.previewVersion(id), await S.restoreVersion(id, ALL)]) assert.deepEqual([res.ok, res.kind, res.message], [false, 'format', statusMessage('format')]);
  for (const id of [newer, syncNewer]) for (const res of [await S.previewVersion(id), await S.restoreVersion(id, ALL)]) assert.deepEqual([res.ok, res.kind, res.message], [false, 'blocked', BLOCKED_TEXT]);
  assert.equal(JSON.stringify(plain(S.state.user)), state);
  S.stopSync();
});

test('un fichier d\'un format ancien (3, 5, 7) est migré en mémoire puis restauré : planning et repas conservés', async () => {
  const { remoteOf } = await import('./upgrade-fixtures.mjs');
  for (const format of [3, 5, 7]) {
    const { S, provider, timers } = await start();
    const id = addVersion(provider, remoteOf(format), { dataFormat: format });
    const prev = await S.previewVersion(id);
    assert.equal(prev.ok, true, `format ${format}`);
    assert.ok(prev.categories.find((c) => c.id === 'meals').differs);
    const res = await S.restoreVersion(id, ['plan', 'meals', 'week', 'profile']);
    assert.equal(res.ok, true, `format ${format}`);
    assert.deepEqual(S.state.user.meals.map((m) => m.id), ['perso-m1', 'perso-m2'], `repas, format ${format}`);
    assert.ok(S.state.plan?.days.length === 2 || format < 2, `planning, format ${format}`);
    assert.equal(provider.remote().text.includes('"dataFormat": 8'), true, 'le dépôt reste au format courant');
    await timers.advance(5000);
    S.stopSync();
  }
});
