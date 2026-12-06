// tests/sync/store-test-connection.test.mjs — « Tester la connexion » (§ 7.2, lot 6) : contrôle et lecture seulement, rien n'est écrit, aucun message ne cite le jeton. Fournisseur en mémoire, stockage factice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { memory, CONN, boot, setConn } from './store-harness.mjs';
import { SyncError } from '../../src/sync/errors.js';
import { serialize } from '../../src/sync/file.js';
import { createMemoryProvider } from './helpers.mjs';
import { INPUT, photo, userOf, remoteMeal, fillRemote, seed } from './store-connect-helpers.mjs';

globalThis.fetch = async () => { throw new Error('aucune requête réseau attendue dans ce test'); };

async function page() {
  seed(userOf({ meals: [remoteMeal('perso-a', 'Repas local')] }));
  return boot();
}
const providerWith = (remote) => { const provider = createMemoryProvider(); if (remote) fillRemote(provider, remote); return provider; };

test('fichier distant garni : réussite et nombre d\'éléments vivants (pierres tombales exclues) ; ni stockage ni état modifiés', async () => {
  const S = await page();
  const provider = providerWith(userOf({ meals: [remoteMeal('perso-b', 'Repas du dépôt'), remoteMeal('perso-c', 'Autre repas')] }));
  const before = photo(S);
  const res = await S.testSync(INPUT, { provider });
  assert.equal(res.ok, true);
  assert.equal(res.empty, false);
  assert.ok(res.count >= 2, `au moins les deux repas (reçu : ${res.count})`);
  assert.deepEqual(photo(S), before, 'rien n\'a changé');
  assert.deepEqual(provider.calls.map((c) => c.op), ['check', 'pull'], 'aucune écriture dans le dépôt');
});

test('fichier distant absent : « empty », rien n\'est créé', async () => {
  const S = await page();
  const provider = providerWith(null);
  assert.deepEqual(await S.testSync(INPUT, { provider }), { ok: true, empty: true, count: 0 });
  assert.equal(provider.remote(), null);
  assert.deepEqual(provider.calls.map((c) => c.op), ['check', 'pull']);
});

test('dépôt public : refus avant toute lecture', async () => {
  const S = await page();
  const provider = createMemoryProvider({ isPrivate: false });
  const res = await S.testSync(INPUT, { provider });
  assert.equal(res.ok, false);
  assert.equal(res.kind, 'public');
  assert.match(res.message, /public/);
  assert.deepEqual(provider.calls.map((c) => c.op), ['check']);
});

test('chaque erreur du fournisseur donne son message du § 5.4, sans citer le jeton ni le message d\'origine', async () => {
  const S = await page();
  for (const kind of ['auth', 'notfound', 'network', 'server', 'ratelimit']) {
    const provider = createMemoryProvider();
    provider.failNext('check', new SyncError(kind, `échec avec ${CONN.token}`));
    const res = await S.testSync(INPUT, { provider });
    assert.equal(res.ok, false, kind);
    assert.equal(res.kind, kind);
    assert.ok(res.message.length > 10 && !res.message.includes(CONN.token), kind);
  }
});

test('fichier distant non reconnu ou d\'un format plus récent : erreurs « format » et « blocked »', async () => {
  const S = await page();
  const junk = createMemoryProvider();
  junk.writeRemote('ceci n\'est pas un fichier NutriCible');
  assert.equal((await S.testSync(INPUT, { provider: junk })).kind, 'format');
  const newer = createMemoryProvider();
  newer.writeRemote(serialize({}, { dataFormat: 99 }));
  const res = await S.testSync(INPUT, { provider: newer });
  assert.equal(res.ok, false);
  assert.equal(res.kind, 'blocked');
});

test('entrées invalides : dépôt malformé, jeton absent (aucune requête) ; jeton enregistré réutilisé pour le même dépôt', async () => {
  const S = await page();
  const provider = providerWith(userOf());
  assert.equal((await S.testSync({ repo: 'pas un dépôt', token: 'x' }, { provider })).kind, 'invalid');
  assert.equal((await S.testSync({ repo: CONN.repo, token: '  \n ' }, { provider })).kind, 'invalid');
  assert.deepEqual(provider.calls, [], 'aucune requête sur une entrée invalide');
  setConn();
  const seen = [];
  const watching = { ...provider, check: async () => { seen.push('check'); return { ok: true, isPrivate: true }; }, pull: provider.pull };
  assert.equal((await S.testSync({ repo: CONN.repo, token: '' }, { provider: watching })).ok, true, 'le jeton enregistré sert');
  assert.equal((await S.testSync({ repo: 'octo/autre', token: '' }, { provider: watching })).kind, 'invalid', 'autre dépôt : le jeton enregistré ne sert pas');
  memory.clear();
});
