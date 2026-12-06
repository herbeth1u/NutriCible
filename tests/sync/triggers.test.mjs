// tests/sync/triggers.test.mjs — déclencheurs du § 5.3 : une ligne de test par événement, avec minuteurs et page simulés.
import test from 'node:test';
import assert from 'node:assert/strict';
import { attachTriggers } from '../../src/sync/triggers.js';
import { createFakeEnv, createFakeTimers } from './fake-timers.mjs';

function setup({ online = true, hidden = false, lastCycleAt } = {}) {
  const timers = createFakeTimers();
  const env = createFakeEnv({ online, hidden });
  const events = [];
  const handlers = { onSync: (reason) => events.push(reason), onLeave: () => events.push('leave'), onOffline: () => events.push('offline'), ...(lastCycleAt ? { lastCycleAt: () => lastCycleAt(timers.now()) } : {}) };
  const detach = attachTriggers({ doc: env.doc, win: env.win, nav: env.nav, setTimer: timers.setTimer, clearTimer: timers.clearTimer, now: timers.now }, handlers);
  return { timers, env, events, detach };
}

test('sondage : un cycle toutes les 20 s, onglet visible', async () => {
  const { timers, events } = setup();
  await timers.advance(19_999);
  assert.deepEqual(events, []);
  await timers.advance(1);
  assert.deepEqual(events, ['poll']);
  await timers.advance(40_000);
  assert.deepEqual(events, ['poll', 'poll', 'poll']);
});

test('onglet caché : onLeave, sondage suspendu ; onglet visible : cycle immédiat et sondage repris', async () => {
  const { timers, env, events } = setup();
  await timers.advance(5_000);
  env.hide();
  assert.deepEqual(events, ['leave']);
  assert.equal(timers.pending(), 0, 'plus de minuteur de sondage');
  await timers.advance(120_000);
  assert.deepEqual(events, ['leave']);
  env.show();
  assert.deepEqual(events, ['leave', 'visible']);
  await timers.advance(20_000);
  assert.deepEqual(events, ['leave', 'visible', 'poll']);
});

test('focus : cycle immédiat, au plus un toutes les 2 s', async () => {
  const { timers, env, events } = setup();
  env.focus();
  env.focus();
  assert.deepEqual(events, ['focus']);
  await timers.advance(1_999);
  env.focus();
  assert.deepEqual(events, ['focus']);
  await timers.advance(1);
  env.focus();
  assert.deepEqual(events, ['focus', 'focus']);
});

test('l\'écart de 2 s est partagé entre focus, visibilité et retour du réseau', async () => {
  const { timers, env, events } = setup();
  env.focus();
  env.hide();
  env.show(); // moins de 2 s après le focus : pas de cycle
  env.goOffline();
  env.goOnline(); // idem
  assert.deepEqual(events, ['focus', 'leave', 'offline']);
  await timers.advance(2_000);
  env.goOnline();
  assert.deepEqual(events, ['focus', 'leave', 'offline', 'online']);
});

test('l\'écart de 2 s se compte aussi depuis le dernier cycle donné par lastCycleAt()', async () => {
  let cycleAt = null;
  const { timers, env, events } = setup({ lastCycleAt: () => cycleAt });
  cycleAt = timers.now() - 500;
  env.focus();
  assert.deepEqual(events, [], 'dernier cycle il y a 500 ms');
  cycleAt = timers.now() - 2_000;
  env.focus();
  assert.deepEqual(events, ['focus']);
});

test('pagehide : onLeave, sans écart minimal', () => {
  const { env, events } = setup();
  env.pagehide();
  env.pagehide();
  assert.deepEqual(events, ['leave', 'leave']);
});

test('offline : onOffline et sondage suspendu ; online : cycle immédiat et sondage repris', async () => {
  const { timers, env, events } = setup();
  env.goOffline();
  assert.deepEqual(events, ['offline']);
  assert.equal(timers.pending(), 0);
  await timers.advance(300_000);
  assert.deepEqual(events, ['offline']);
  env.goOnline();
  assert.deepEqual(events, ['offline', 'online']);
  await timers.advance(20_000);
  assert.equal(events.at(-1), 'poll');
});

test('démarrage onglet caché ou hors ligne : aucun sondage armé', () => {
  assert.equal(setup({ hidden: true }).timers.pending(), 0);
  assert.equal(setup({ online: false }).timers.pending(), 0);
});

test('detach : écouteurs retirés, minuteur de sondage annulé, plus aucun événement transmis', async () => {
  const { timers, env, events, detach } = setup();
  assert.ok(env.listeners() >= 5);
  detach();
  assert.equal(env.listeners(), 0);
  assert.equal(timers.pending(), 0);
  env.focus(); env.pagehide(); env.hide(); env.goOffline();
  await timers.advance(60_000);
  assert.deepEqual(events, []);
});

test('online limité par l\'écart de 2 s : rejoué à la fin de la fenêtre (sinon `offline` ne se résout pas)', async () => {
  const { timers, env, events } = setup();
  env.focus();
  await timers.advance(300);
  env.goOffline();
  env.goOnline(); // 300 ms après le focus : limité
  assert.deepEqual(events, ['focus', 'offline']);
  await timers.advance(1_699);
  assert.deepEqual(events, ['focus', 'offline']);
  await timers.advance(1);
  assert.deepEqual(events, ['focus', 'offline', 'online'], 'rejoué à t = 2 s après le focus, une seule fois');
  await timers.advance(1_000);
  assert.equal(events.filter((e) => e === 'online').length, 1);
});

test('online rejoué : annulé si le réseau repart avant la fin de la fenêtre, et par detach()', async () => {
  const a = setup();
  a.env.focus();
  a.env.goOffline();
  a.env.goOnline();
  a.env.goOffline();
  await a.timers.advance(5_000);
  assert.deepEqual(a.events, ['focus', 'offline', 'offline']);
  const b = setup();
  b.env.focus();
  b.env.goOffline();
  b.env.goOnline();
  b.detach();
  assert.equal(b.timers.pending(), 0, 'plus aucun minuteur');
  await b.timers.advance(5_000);
  assert.deepEqual(b.events, ['focus', 'offline']);
});
