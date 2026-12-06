// tests/sync/engine.test.mjs — moteur : transitions de la machine à états (§ 5.1), un cycle (§ 5.2), déclencheurs (§ 5.3), regroupement, arrêt. Temps et page simulés.
import test from 'node:test';
import assert from 'node:assert/strict';
import { toRecords } from '../../src/sync/records.js';
import { calls, createDevice, mealCopy } from './engine-helpers.mjs';
import { fictiveUser } from './fixtures.mjs';

const base = () => fictiveUser(3, 2);
const statuses = (engine) => { const seen = []; engine.subscribe((s) => seen.push(s.status)); return seen; };
const addMeal = (d, id) => { d.port.edit((u) => u.meals.push(mealCopy(u, id, `Repas ${id}`))); d.engine.notifyChange(); };

test('off → syncing → idle : premier cycle sans fichier distant (vérification privée, lecture, envoi initial) puis clé `sync` écrite', async () => {
  const d = createDevice({ user: base() });
  const seen = statuses(d.engine);
  const t0 = d.timers.now();
  assert.equal(d.engine.getStatus().status, 'off');
  d.engine.start();
  await d.timers.advance(10);
  assert.deepEqual(seen, ['syncing', 'idle']);
  assert.deepEqual(d.log.map((c) => c.op), ['check', 'pull', 'push']);
  const saved = d.port.saved();
  assert.deepEqual(Object.keys(saved.meta).sort(), [...toRecords(base()).keys()].sort());
  assert.ok(saved.rev?.sha && saved.dirty === false && saved.lastSyncAt === t0 && saved.deviceId === 'aaaaaaaa' && saved.repo === 'moi/depot', 'champs conservés et mis à jour');
  assert.equal(d.engine.getStatus().message, null);
  assert.deepEqual(Object.keys(JSON.parse(d.inner.remote().text).records).sort(), Object.keys(saved.meta).sort());
});

test('idle → pending → syncing → idle : l\'envoi part 1 500 ms après la dernière modification (minuteur réarmé à chaque modification)', async () => {
  const d = createDevice({ user: base() });
  d.engine.start();
  await d.timers.advance(10);
  const seen = statuses(d.engine);
  addMeal(d, 'repas-1');
  assert.equal(d.engine.getStatus().status, 'pending');
  assert.equal(d.port.saved().dirty, true, 'dirty est écrit tout de suite');
  await d.timers.advance(1_000);
  addMeal(d, 'repas-2'); // réarme le minuteur
  await d.timers.advance(1_499);
  assert.equal(calls(d, 'push').length, 1, 'rien de plus avant 1 500 ms');
  await d.timers.advance(1);
  assert.deepEqual(seen, ['pending', 'syncing', 'idle']);
  assert.equal(calls(d, 'push').length, 2);
  assert.ok(JSON.parse(d.inner.remote().text).records['meal/repas-2']);
  assert.equal(d.port.saved().dirty, false);
});

test('stop() ramène à off depuis n\'importe quel état : minuteurs annulés, écouteurs retirés', async () => {
  for (const setup of [() => {}, (d) => addMeal(d, 'repas-1'), (d) => d.net.offline = true]) {
    const d = createDevice({ user: base() });
    d.engine.start();
    await d.timers.advance(10);
    setup(d);
    if (d.net.offline) { d.engine.notifyChange(); await d.timers.advance(2_000); }
    d.engine.stop();
    assert.equal(d.engine.getStatus().status, 'off');
    assert.equal(d.timers.pending(), 0, 'aucun minuteur : sondage, envoi différé, reprise, vérification du dépôt');
    assert.equal(d.env.listeners(), 0);
  }
});

test('subscribe : un appel par changement, désabonnement possible, un écouteur en échec n\'arrête pas les autres', async () => {
  const d = createDevice({ user: base() });
  const a = [];
  const off = d.engine.subscribe((s) => a.push(s.status));
  d.engine.subscribe(() => { throw new Error('écouteur défaillant'); });
  const b = statuses(d.engine);
  d.engine.start();
  await d.timers.advance(10);
  off();
  addMeal(d, 'repas-1');
  assert.deepEqual(a, ['syncing', 'idle']);
  assert.deepEqual(b, ['syncing', 'idle', 'pending']);
});

test('déclencheur : sondage toutes les 20 s, onglet visible ; la lecture conditionnelle (304) ne fusionne ni n\'envoie rien', async () => {
  const d = createDevice({ user: base() });
  d.engine.start();
  await d.timers.advance(10);
  await d.timers.advance(20_000);
  await d.timers.advance(20_000);
  assert.equal(calls(d, 'pull').length, 3);
  assert.equal(calls(d, 'push').length, 1);
  assert.deepEqual(calls(d, 'pull')[1].args[0], d.port.saved().rev, 'lecture conditionnelle avec la dernière révision');
  assert.deepEqual(d.port.applied, []);
});

test('déclencheur : onglet visible, focus et retour du réseau lancent un cycle si le dernier date d\'au moins 2 s', async () => {
  const d = createDevice({ user: base() });
  d.engine.start();
  await d.timers.advance(10);
  const pulls = () => calls(d, 'pull').length;
  d.env.focus();
  await d.timers.advance(1);
  assert.equal(pulls(), 1, 'moins de 2 s après le dernier cycle : rien');
  await d.timers.advance(2_000);
  d.env.focus();
  await d.timers.advance(1);
  assert.equal(pulls(), 2);
  await d.timers.advance(2_000);
  d.env.hide();
  d.env.show();
  await d.timers.advance(1);
  assert.equal(pulls(), 3, 'visibilité');
  await d.timers.advance(2_000);
  d.env.goOffline();
  d.env.goOnline();
  await d.timers.advance(1);
  assert.equal(pulls(), 4, 'retour du réseau');
});

test('déclencheur : onglet caché, le sondage est suspendu (aucune requête en 5 minutes), puis repris à l\'affichage', async () => {
  const d = createDevice({ user: base() });
  d.engine.start();
  await d.timers.advance(10);
  d.env.hide();
  const n = d.log.length;
  await d.timers.advance(300_000);
  assert.equal(d.log.length, n, 'sans modification, rien à envoyer à la fermeture et aucun sondage');
  d.env.show();
  await d.timers.advance(1);
  assert.equal(d.log.length, n + 1);
});

test('déclencheur : onglet caché ou pagehide avec des modifications : envoi immédiat en keepalive (texte ≤ 60 000 octets)', async () => {
  for (const leave of [(d) => d.env.hide(), (d) => d.env.pagehide()]) {
    const d = createDevice({ user: base() });
    d.engine.start();
    await d.timers.advance(10);
    addMeal(d, 'repas-1');
    leave(d);
    await d.timers.advance(1_100); // avant les 1 500 ms du minuteur ; l'écart de 1 s entre deux écritures (invariant 10) s'applique aussi ici
    const pushes = calls(d, 'push');
    assert.equal(pushes.length, 2);
    assert.deepEqual(pushes[1].args[2], { keepalive: true });
    assert.equal(pushes[0].args[2], undefined, 'envoi ordinaire : pas d\'option');
    assert.ok(JSON.parse(d.inner.remote().text).records['meal/repas-1']);
  }
});

test('déclencheur : offline → état offline, minuteurs suspendus, aucune requête ; online → cycle, les modifications partent', async () => {
  const d = createDevice({ user: base() });
  d.engine.start();
  await d.timers.advance(10);
  d.env.goOffline();
  assert.equal(d.engine.getStatus().status, 'offline');
  addMeal(d, 'repas-1');
  assert.equal(d.engine.getStatus().status, 'offline', 'une modification hors ligne ne change pas l\'état');
  assert.equal(d.engine.getStatus().dirty, true);
  const n = d.log.length;
  await d.timers.advance(600_000);
  assert.equal(d.log.length, n);
  d.env.goOnline();
  await d.timers.advance(10);
  assert.equal(d.engine.getStatus().status, 'idle');
  assert.ok(JSON.parse(d.inner.remote().text).records['meal/repas-1']);
});

test('regroupement : les demandes reçues pendant un cycle donnent un seul cycle suivant', async () => {
  const d = createDevice({ user: base() });
  d.inner.setLatency(500);
  d.engine.start();
  await d.timers.advance(100);
  const waits = [d.engine.syncNow(), d.engine.syncNow(), d.engine.syncNow()];
  addMeal(d, 'repas-1');
  d.env.focus();
  await d.timers.advance(10_000);
  await Promise.all(waits);
  assert.equal(d.engine.getStatus().cycles, 2, 'le premier cycle, puis un seul de plus');
  assert.equal(calls(d, 'pull').length, 2);
  assert.ok(JSON.parse(d.inner.remote().text).records['meal/repas-1']);
});

test('dirty persisté : une modification non envoyée (réseau coupé) est rejouée au redémarrage, sans copie du distant (lecture complète)', async () => {
  const a = createDevice({ user: base() });
  a.engine.start();
  await a.timers.advance(10);
  addMeal(a, 'repas-1');
  a.net.offline = true; // l'envoi échoue
  a.env.pagehide();
  await a.timers.advance(10);
  a.engine.stop();
  const saved = a.port.saved();
  assert.equal(saved.dirty, true);
  const b = createDevice({ user: a.port.snapshot(), saved, inner: a.inner, timers: a.timers });
  assert.equal(b.engine.getStatus().dirty, false);
  b.engine.start();
  assert.equal(b.engine.getStatus().dirty, true);
  await b.timers.advance(10);
  assert.equal(calls(b, 'pull')[0].args[0], null, 'dirty sans copie du distant : lecture complète');
  assert.ok(JSON.parse(a.inner.remote().text).records['meal/repas-1']);
  assert.equal(b.port.saved().dirty, false);
});

test('redémarrage sans modification : lecture conditionnelle avec la révision enregistrée, réponse 304, rien n\'est envoyé', async () => {
  const a = createDevice({ user: base() });
  a.engine.start();
  await a.timers.advance(10);
  a.engine.stop();
  const b = createDevice({ user: a.port.snapshot(), saved: a.port.saved(), inner: a.inner, timers: a.timers });
  b.engine.start();
  await b.timers.advance(10);
  assert.deepEqual(calls(b, 'pull')[0].args[0], a.port.saved().rev);
  assert.equal(calls(b, 'push').length, 0);
  assert.equal(b.engine.getStatus().status, 'idle');
});

test('deux appareils : les données distantes sont appliquées sans écho (invariant 6) et les lectures suivantes ne renvoient rien', async () => {
  const a = createDevice({ user: base() });
  const b = createDevice({ user: base(), inner: a.inner, timers: a.timers, deviceId: 'bbbbbbbb' });
  a.engine.start();
  await a.timers.advance(10);
  b.engine.start();
  await b.timers.advance(20_000);
  assert.deepEqual(a.port.applied, [], 'mêmes valeurs : seul `meta` est mis à jour');
  addMeal(a, 'repas-1');
  await a.timers.advance(1_600);
  const pushesB = calls(b, 'push').length;
  await b.timers.advance(20_000); // sondage de B
  assert.deepEqual(b.port.applied, [['meals']]);
  assert.ok(b.port.snapshot().meals.some((m) => m.id === 'repas-1'));
  await b.timers.advance(120_000);
  assert.equal(calls(b, 'push').length, pushesB, 'aucun écho : B n\'a rien renvoyé');
  assert.equal(b.port.saved().meta['meal/repas-1'].t, a.port.saved().meta['meal/repas-1'].t);
});

test('stop() pendant un cycle : minuteurs annulés, plus aucune écriture ni application quand la réponse arrive, les attentes sont résolues', async () => {
  const d = createDevice({ user: base() });
  d.inner.setLatency(500);
  d.engine.start();
  const pending = d.engine.syncNow();
  await d.timers.advance(100);
  d.engine.stop();
  const writes = d.port.writes;
  assert.equal(d.timers.pending(), 1, 'seule l\'attente de la réponse du fournisseur, qui n\'est pas un minuteur du moteur');
  await d.timers.advance(5_000);
  await pending;
  assert.deepEqual(d.log.map((c) => c.op), ['check'], 'aucune requête de plus après l\'arrêt');
  assert.equal(d.port.writes, writes);
  assert.equal(d.engine.getStatus().status, 'off');
  assert.equal(d.timers.pending(), 0);
});
