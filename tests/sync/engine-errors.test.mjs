// tests/sync/engine-errors.test.mjs — erreurs et reprise (tableau du § 5.4 : état, reprise, message), recul, vérification « dépôt privé » (§ 5.7), invariant 9.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SyncError } from '../../src/sync/errors.js';
import { calls, createDevice, remoteText } from './engine-helpers.mjs';
import { fictiveUser } from './fixtures.mjs';

const base = () => fictiveUser(3, 2);
/** Journal des changements d'état : { status, kind, at (heure du changement), retryAt, message }. */
const track = (d) => { const out = []; d.engine.subscribe((s) => out.push({ status: s.status, kind: s.kind, at: d.timers.now(), retryAt: s.retryAt, message: s.message })); return out; };
const MESSAGES = {
  auth: "Jeton refusé ou sans droit d'écriture sur ce dépôt.",
  notfound: "Dépôt introuvable : vérifie « propriétaire/dépôt » et l'accès du jeton à ce dépôt.",
  public: 'Ce dépôt est public : la synchronisation est refusée pour protéger tes données.',
  conflict: 'Conflit répété avec un autre appareil, nouvel essai automatique.',
  network: 'Hors ligne : les modifications seront envoyées au retour du réseau.',
  server: 'GitHub est momentanément indisponible, nouvel essai automatique.',
  format: "Le fichier distant n'est pas un fichier NutriCible. L'appli n'y touche pas.",
  blocked: 'Un autre appareil utilise une version plus récente. Mets cette appli à jour.',
  storage: "Impossible d'enregistrer l'état de synchronisation (stockage plein)",
};
const lastOf = (events, status) => events.findLast((e) => e.status === status);

for (const kind of ['auth', 'notfound', 'format']) {
  test(`${kind} : état error, aucune reprise automatique, message du § 5.4, « Réessayer » relance, les modifications restent locales (dirty)`, async () => {
    const d = createDevice({ user: base() });
    const events = track(d);
    d.inner.failNext('pull', kind);
    d.engine.start();
    await d.timers.advance(10);
    assert.deepEqual([events.at(-1).status, events.at(-1).kind, events.at(-1).message, events.at(-1).retryAt], ['error', kind, MESSAGES[kind], null]);
    const before = structuredClone(d.port.snapshot());
    d.port.edit((u) => { u.meals[0].name = 'Renommé en local'; });
    d.engine.notifyChange();
    d.env.focus(); d.env.show();
    await d.timers.advance(3_600_000);
    assert.deepEqual(d.log.map((c) => c.op), ['check', 'pull'], 'ni sondage, ni focus, ni minuteur : plus aucune requête pendant une heure');
    assert.equal(d.engine.getStatus().status, 'error');
    assert.equal(d.engine.getStatus().dirty, true);
    assert.equal(d.port.snapshot().meals[0].name, 'Renommé en local');
    assert.equal(before.meals.length, d.port.snapshot().meals.length, 'rien de perdu en local');
    await d.engine.syncNow();
    assert.equal(d.engine.getStatus().status, 'idle');
    assert.equal(JSON.parse(d.inner.remote().text).records[`meal/${before.meals[0].id}`].v.name, 'Renommé en local');
  });
}

test('public : error, aucune requête sauf la vérification ; « Réessayer » ne refait que la vérification tant que le dépôt est public', async () => {
  const d = createDevice({ user: base() });
  d.net.isPrivate = false;
  const events = track(d);
  d.engine.start();
  await d.timers.advance(3_600_000);
  assert.deepEqual([events.at(-1).status, events.at(-1).kind, events.at(-1).message], ['error', 'public', MESSAGES.public]);
  assert.deepEqual(d.log.map((c) => c.op), ['check']);
  await d.engine.syncNow();
  assert.deepEqual(d.log.map((c) => c.op), ['check', 'check']);
  d.net.isPrivate = true;
  await d.engine.syncNow();
  assert.deepEqual([d.engine.getStatus().status, calls(d, 'push').length], ['idle', 1]);
});

test('conflict : 5 tentatives lecture → fusion → envoi, puis error avec recul de 2 000 ms ; le cycle suivant réussit et remet le recul à zéro', async () => {
  const d = createDevice({ user: base() });
  const events = track(d);
  for (let i = 0; i < 5; i += 1) d.inner.failNext('push', 'conflict');
  d.engine.start();
  while (!lastOf(events, 'error')) await d.timers.advance(100); // on s'arrête dès l'erreur, avant la reprise
  const failed = lastOf(events, 'error');
  assert.equal(failed.kind, 'conflict');
  assert.equal(failed.message, MESSAGES.conflict);
  assert.equal(failed.retryAt - failed.at, 2_000);
  assert.equal(calls(d, 'push').length, 5);
  assert.equal(calls(d, 'pull').length, 5);
  assert.equal(d.engine.getStatus().dirty, true);
  await d.timers.advance(failed.retryAt - d.timers.now() + 10);
  assert.equal(d.engine.getStatus().status, 'idle');
  assert.equal(calls(d, 'push').length, 6);
});

test('conflict : quatre conflits puis un succès, le cycle aboutit sans erreur', async () => {
  const d = createDevice({ user: base() });
  const events = track(d);
  for (let i = 0; i < 4; i += 1) d.inner.failNext('push', 'conflict');
  d.engine.start();
  await d.timers.advance(10_000);
  assert.deepEqual(events.map((e) => e.status), ['syncing', 'idle']);
  assert.equal(calls(d, 'push').length, 5);
});

test('ratelimit : error, attente de la date donnée mais au moins 60 000 ms, message avec l\'heure de reprise', async () => {
  for (const [given, wait] of [[90_000, 90_000], [5_000, 60_000], [undefined, 60_000]]) {
    const d = createDevice({ user: base() });
    const events = track(d);
    d.inner.failNext('pull', new SyncError('ratelimit', 'limite', { retryAfterMs: given }));
    d.engine.start();
    await d.timers.advance(10);
    const failed = lastOf(events, 'error');
    assert.equal(failed.kind, 'ratelimit');
    assert.equal(failed.retryAt - failed.at, wait);
    assert.match(failed.message, /^Limite de débit GitHub atteinte, reprise à \d{2}:\d{2}\.$/);
    const n = d.log.length;
    await d.timers.advance(wait - 20);
    assert.equal(d.log.length, n, 'aucune requête avant la reprise');
    await d.timers.advance(40);
    assert.equal(d.engine.getStatus().status, 'idle');
  }
});

test('network : état offline, reprise par recul 2 000, 4 000, 8 000 ms (gigue nulle), puis par l\'événement online si le réseau est coupé', async () => {
  const d = createDevice({ user: base() });
  const events = track(d);
  for (let i = 0; i < 3; i += 1) d.inner.failNext('pull', 'network');
  d.engine.start();
  await d.timers.advance(20_000);
  const offline = events.filter((e) => e.status === 'offline');
  assert.deepEqual(offline.map((e) => e.retryAt - e.at), [2_000, 4_000, 8_000]);
  assert.equal(offline[0].message, MESSAGES.network);
  assert.equal(d.engine.getStatus().status, 'idle');
  d.net.offline = true;
  d.env.goOffline();
  d.engine.syncNow();
  await d.timers.advance(600_000);
  assert.equal(d.engine.getStatus().status, 'offline');
  assert.equal(d.timers.pending() <= 2, true, 'aucune reprise armée : poll suspendu, seul le contrôle du dépôt reste');
  d.net.offline = false;
  d.env.goOnline();
  await d.timers.advance(10);
  assert.equal(d.engine.getStatus().status, 'idle');
});

test('server : error avec recul exponentiel exact (2 000 … 256 000 puis 300 000 ms), remis à zéro par un cycle réussi', async () => {
  const d = createDevice({ user: base() });
  const events = track(d);
  for (let i = 0; i < 9; i += 1) d.inner.failNext('pull', 'server');
  d.engine.start();
  await d.timers.advance(900_000);
  const delays = events.filter((e) => e.kind === 'server').map((e) => e.retryAt - e.at);
  assert.deepEqual(delays, [2_000, 4_000, 8_000, 16_000, 32_000, 64_000, 128_000, 256_000, 300_000]);
  assert.equal(events.find((e) => e.kind === 'server').message, MESSAGES.server);
  assert.equal(d.engine.getStatus().status, 'idle');
  d.inner.failNext('pull', 'server');
  await d.engine.syncNow();
  assert.equal(lastOf(events, 'error').retryAt - lastOf(events, 'error').at, 2_000, 'le recul repart de 2 000 ms');
});

test('recul : la gigue vient du tirage injecté (±20 %)', async () => {
  for (const [random, expected] of [[() => 0, 1_600], [() => 0.999999, 2_400]]) {
    const d = createDevice({ user: base(), random });
    const events = track(d);
    d.inner.failNext('pull', 'server');
    d.engine.start();
    await d.timers.advance(10);
    assert.ok(Math.abs(lastOf(events, 'error').retryAt - lastOf(events, 'error').at - expected) <= 1);
  }
});

test('fichier distant d\'un format plus récent : blocked, message, aucune écriture ni autre lecture, même sur demande', async () => {
  const d = createDevice({ user: base() });
  d.inner.writeRemote(remoteText({}, 9));
  const text = d.inner.remote().text;
  const events = track(d);
  d.engine.start();
  await d.timers.advance(10);
  assert.deepEqual([events.at(-1).status, events.at(-1).message], ['blocked', MESSAGES.blocked]);
  d.port.edit((u) => { u.meals[0].name = 'x'; });
  d.engine.notifyChange();
  d.env.focus(); d.env.hide(); d.env.show();
  await d.engine.syncNow();
  await d.timers.advance(3_600_000);
  assert.deepEqual(d.log.map((c) => c.op), ['check', 'pull']);
  assert.equal(d.inner.remote().text, text);
  assert.equal(d.engine.getStatus().status, 'blocked');
});

test('fichier distant d\'un format plus ancien : aucune écriture (la mise à niveau du dépôt est du lot 5), état error « upgrade »', async () => {
  const d = createDevice({ user: base() });
  d.inner.writeRemote(remoteText({}, 7));
  d.engine.start();
  await d.timers.advance(10);
  assert.deepEqual([d.engine.getStatus().status, d.engine.getStatus().kind], ['error', 'upgrade']);
  assert.equal(calls(d, 'push').length, 0);
});

test('stockage plein (cas 34) : le cycle continue en mémoire, error « storage », puis retour à idle quand l\'écriture redevient possible', async () => {
  const d = createDevice({ user: base() });
  d.port.full = true;
  d.engine.start();
  await d.timers.advance(10);
  assert.deepEqual([d.engine.getStatus().status, d.engine.getStatus().kind, d.engine.getStatus().message], ['error', 'storage', MESSAGES.storage]);
  assert.equal(calls(d, 'push').length, 1, 'la synchronisation elle-même a eu lieu');
  d.port.edit((u) => { u.meals[0].name = 'x'; });
  d.engine.notifyChange();
  await d.timers.advance(1_600);
  assert.equal(calls(d, 'push').length, 2, 'et continue');
  d.port.full = false;
  await d.engine.syncNow();
  assert.equal(d.engine.getStatus().status, 'idle');
});

// Invariant 9 : aucune écriture si le dépôt n'est pas privé, si le format distant est plus récent, ou sans lecture réussie.
test('invariant 9 : sans lecture réussie, jamais d\'écriture, même avec des modifications en attente', async () => {
  const d = createDevice({ user: base() });
  for (let i = 0; i < 12; i += 1) d.inner.failNext('pull', i % 2 ? 'network' : 'server');
  d.engine.start();
  d.port.edit((u) => { u.meals[0].name = 'x'; });
  d.engine.notifyChange();
  await d.timers.advance(1_000_000);
  assert.ok(calls(d, 'pull').length >= 10);
  assert.equal(calls(d, 'push').length, 0);
});

test('cas 4 et invariant 9 : dépôt devenu public en cours de route, détecté au plus tard après REPO_CHECK_MS, puis plus aucune requête', async () => {
  const d = createDevice({ user: base() });
  const t0 = d.timers.now();
  const events = track(d);
  d.engine.start();
  await d.timers.advance(60_000);
  d.net.isPrivate = false;
  while (!lastOf(events, 'error')) await d.timers.advance(1_000);
  assert.equal(lastOf(events, 'error').kind, 'public');
  assert.ok(lastOf(events, 'error').at - t0 <= 1_800_000, 'au plus tard 30 minutes après la dernière vérification');
  const n = d.log.length;
  d.port.edit((u) => { u.meals[0].name = 'x'; });
  d.engine.notifyChange();
  d.env.focus(); d.env.hide(); d.env.show();
  await d.timers.advance(3_600_000);
  assert.equal(d.log.length, n, 'plus aucune requête, ni lecture ni écriture');
  assert.equal(calls(d, 'push').length, 1);
  assert.equal(d.engine.getStatus().dirty, true);
});
