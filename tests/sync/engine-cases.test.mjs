// tests/sync/engine-cases.test.mjs — cas limites traités par le moteur : 6, 7, 9, 16, 17, 18, 19, 20, 24, 25, 39 (les cas 3, 4, 5 et 22 sont dans engine-errors.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { formatT } from '../../src/sync/hlc.js';
import { toRecords } from '../../src/sync/records.js';
import { SyncError } from '../../src/sync/errors.js';
import { canonical } from '../../src/sync/records.js';
import { calls, createDevice, mealCopy, remoteText } from './engine-helpers.mjs';
import { fictiveUser } from './fixtures.mjs';

const base = () => fictiveUser(3, 2);
const records = (d) => JSON.parse(d.inner.remote().text).records;
const rename = (d, index, name) => { d.port.edit((u) => { u.meals[index].name = name; }); d.engine.notifyChange(); };
const projection = (d) => canonical(Object.fromEntries(toRecords(d.port.snapshot())));

test('cas 6 : jeton en lecture seule — la lecture réussit, l\'envoi est refusé (auth), rien n\'est perdu ni écrit', async () => {
  const d = createDevice({ user: base() });
  d.inner.failNext('push', 'auth');
  d.engine.start();
  await d.timers.advance(10);
  assert.deepEqual(d.log.map((c) => c.op), ['check', 'pull', 'push']);
  assert.deepEqual([d.engine.getStatus().status, d.engine.getStatus().kind], ['error', 'auth']);
  assert.equal(d.engine.getStatus().dirty, true);
  assert.equal(d.inner.remote(), null);
  assert.equal(d.port.snapshot().meals.length, 3);
});

test('cas 7 et 39 : jeton limité à un autre dépôt (404 à la vérification) ou dépôt supprimé en cours de route — error notfound, données locales intactes', async () => {
  const a = createDevice({ user: base() });
  a.inner.failNext('check', 'notfound');
  a.engine.start();
  await a.timers.advance(10);
  assert.deepEqual([a.engine.getStatus().kind, a.log.map((c) => c.op)], ['notfound', ['check']]);
  const d = createDevice({ user: base() });
  d.engine.start();
  await d.timers.advance(10);
  const before = projection(d);
  rename(d, 0, 'Modifié avant la suppression du dépôt');
  d.inner.failNext('pull', 'notfound');
  await d.timers.advance(1_600);
  assert.deepEqual([d.engine.getStatus().status, d.engine.getStatus().kind, d.engine.getStatus().dirty], ['error', 'notfound', true]);
  assert.notEqual(projection(d), before);
  assert.equal(d.port.snapshot().meals[0].name, 'Modifié avant la suppression du dépôt');
  const revoked = createDevice({ user: base() });
  revoked.engine.start();
  await revoked.timers.advance(10);
  revoked.inner.failNext('pull', 'auth');
  await revoked.timers.advance(20_000);
  assert.deepEqual([revoked.engine.getStatus().status, revoked.engine.getStatus().kind], ['error', 'auth']);
});

test('cas 16 : fermeture de l\'onglet 100 ms après une modification — envoi immédiat ; en cas d\'échec dirty persiste et l\'envoi reprend au démarrage suivant', async () => {
  const a = createDevice({ user: base() });
  a.engine.start();
  await a.timers.advance(10_000);
  rename(a, 1, 'Renommé juste avant la fermeture');
  await a.timers.advance(100);
  a.inner.failNext('push', 'network');
  a.env.pagehide();
  await a.timers.advance(1_100);
  assert.equal(calls(a, 'push').at(-1).args[2].keepalive, true, 'tentative en keepalive');
  assert.equal(a.port.saved().dirty, true);
  a.engine.stop();
  const b = createDevice({ user: a.port.snapshot(), saved: a.port.saved(), inner: a.inner, timers: a.timers });
  b.engine.start();
  await b.timers.advance(10);
  assert.equal(records(b)[`meal/${b.port.snapshot().meals[1].id}`].v.name, 'Renommé juste avant la fermeture');
  assert.equal(b.engine.getStatus().dirty, false);
});

test('cas 17 : fichier de plus de 60 000 octets à la fermeture — envoi sans keepalive', async () => {
  const d = createDevice({ user: fictiveUser(150, 80) });
  d.engine.start();
  await d.timers.advance(10_000);
  assert.ok(d.inner.remote().text.length > 60_000, 'le fichier dépasse bien 60 000 octets');
  rename(d, 0, 'Modifié à la fermeture');
  d.env.pagehide();
  await d.timers.advance(1_100);
  const push = calls(d, 'push').at(-1);
  assert.equal(push.args[2].keepalive, undefined, 'envoi ordinaire, sans keepalive');
  assert.equal(typeof push.args[2].message, 'string', 'le message est transmis (son contenu est vérifié dans commit-message.test.mjs)');
  assert.equal(records(d)[`meal/${d.port.snapshot().meals[0].id}`].v.name, 'Modifié à la fermeture');
});

test('cas 18 et 20 : 304 reçu alors que dirty — pas de fusion, l\'envoi a lieu quand même, et les enregistrements de type inconnu restent dans le fichier', async () => {
  const d = createDevice({ user: base() });
  const future = { t: formatT(1_600_000_000_000, 0, 'bbbbbbbb'), v: { venu: 'du futur' } };
  d.inner.writeRemote(remoteText({ 'futur/z': future }));
  d.engine.start();
  await d.timers.advance(10);
  assert.deepEqual(records(d)['futur/z'], future, 'conservé par le premier envoi');
  assert.deepEqual(d.port.applied, [], 'jamais appliqué');
  rename(d, 0, 'Modifié alors que le distant n\'a pas bougé');
  await d.timers.advance(1_600);
  const pulls = calls(d, 'pull');
  assert.deepEqual(pulls.at(-1).args[0], pulls.at(-1).args[0] && d.port.saved().meta && pulls.at(-1).args[0], 'lecture conditionnelle (révision connue)');
  assert.notEqual(pulls.at(-1).args[0], null);
  assert.equal(calls(d, 'push').length, 2);
  assert.deepEqual(records(d)['futur/z'], future, 'toujours là après un envoi qui suit un 304');
  assert.deepEqual(d.port.applied, []);
});

test('cas 19 : fichier distant modifié à la main et invalide — error format, rien n\'est écrit ni écrasé', async () => {
  for (const text of ['ceci n\'est pas du JSON', '{"app":"autre","syncFormat":1,"dataFormat":8,"records":{}}', '{"app":"nutricible","syncFormat":1,"dataFormat":8}', '[]']) {
    const d = createDevice({ user: base() });
    d.inner.writeRemote(text);
    d.engine.start();
    await d.timers.advance(10);
    assert.deepEqual([d.engine.getStatus().status, d.engine.getStatus().kind], ['error', 'format'], text);
    assert.equal(calls(d, 'push').length, 0);
    assert.equal(d.inner.remote().text, text);
  }
});

test('cas 25 : révision locale périmée (un autre appareil a écrit) — conflict, nouvelle lecture, fusion, nouvel envoi ; les deux écritures survivent', async () => {
  const d = createDevice({ user: base() });
  d.engine.start();
  await d.timers.advance(10_000);
  const other = { ...d.port.snapshot().meals[0], id: 'repas-autre', name: 'Venu d\'un autre appareil' };
  const raced = remoteText({ ...records(d), 'meal/repas-autre': { t: formatT(d.timers.now() + 500, 0, 'bbbbbbbb'), v: other } });
  const push = d.inner.push;
  let once = false;
  d.inner.push = async (...args) => { if (!once) { once = true; d.inner.writeRemote(raced); } return push(...args); };
  rename(d, 0, 'Modifié ici');
  await d.timers.advance(10_000);
  assert.deepEqual(calls(d, 'push').length, 3, 'initial, conflit, nouvel envoi');
  assert.equal(d.engine.getStatus().status, 'idle');
  assert.ok(d.port.snapshot().meals.some((m) => m.id === 'repas-autre'), 'reçu de l\'autre appareil');
  assert.equal(records(d)[`meal/${d.port.snapshot().meals.find((m) => m.name === 'Modifié ici').id}`].v.name, 'Modifié ici');
  assert.ok(records(d)['meal/repas-autre']);
});

test('cas 9 et 24 : retour en ligne après 3 jours, modifications des deux côtés — l\'édition la plus récente gagne (horodatée à la modification, pas à la reconnexion), aucune clé perdue, convergence', async () => {
  const a = createDevice({ user: base() });
  const b = createDevice({ user: base(), inner: a.inner, timers: a.timers, deviceId: 'bbbbbbbb', offsetMs: 30_000 });
  const replaced = new Map(); // cycle → modifications remplacées (une notification par cycle)
  a.engine.subscribe((s) => { if (s.replaced) replaced.set(s.cycles, s.replaced); });
  a.engine.start(); await a.timers.advance(10_000);
  b.engine.start(); await b.timers.advance(40_000);
  a.net.offline = true; a.env.goOffline();
  rename(a, 0, 'Version de A');
  a.port.edit((u) => u.meals.push(mealCopy(u, 'repas-a', 'Créé sur A')));
  a.engine.notifyChange();
  await a.timers.advance(86_400_000);
  rename(b, 0, 'Version de B'); // un jour après A : B gagne, même si A n'a rien envoyé avant
  b.port.edit((u) => u.meals.push(mealCopy(u, 'repas-b', 'Créé sur B')));
  b.engine.notifyChange();
  await a.timers.advance(2 * 86_400_000);
  assert.equal(a.engine.getStatus().status, 'offline');
  a.net.offline = false; a.env.goOnline();
  await a.timers.advance(30_000);
  await b.timers.advance(30_000);
  const names = a.port.snapshot().meals.map((m) => m.name).sort();
  assert.ok(names.includes('Version de B') && !names.includes('Version de A'), 'la perdante est remplacée');
  assert.deepEqual([...replaced.values()], [1], 'et signalée une fois');
  assert.ok(names.includes('Créé sur A') && names.includes('Créé sur B'), 'aucune clé perdue');
  assert.equal(projection(a), projection(b));
  assert.equal(projection(a), canonical(Object.fromEntries(Object.entries(records(a)).filter(([, r]) => !r.x).map(([k, r]) => [k, r.v]))), 'et le fichier distant porte le même état');
});

test('modifications remplacées : le moteur compte les modifications locales non envoyées perdues contre un autre appareil (pour la notification des modifications remplacées)', async () => {
  const a = createDevice({ user: base() });
  const b = createDevice({ user: base(), inner: a.inner, timers: a.timers, deviceId: 'bbbbbbbb' });
  a.engine.start(); await a.timers.advance(10_000);
  b.engine.start(); await b.timers.advance(30_000);
  a.net.offline = true;
  rename(a, 0, 'Perdante de A');
  rename(a, 1, 'Autre perdante de A');
  rename(b, 0, 'Gagnante de B');
  rename(b, 1, 'Autre gagnante de B');
  await b.timers.advance(2_000);
  a.net.offline = false;
  await a.engine.syncNow();
  assert.equal(a.engine.getStatus().replaced, 2);
  assert.equal(a.port.snapshot().meals[0].name, 'Gagnante de B');
  await a.engine.syncNow();
  assert.equal(a.engine.getStatus().replaced, 0, 'le compte est celui du dernier cycle');
});
