// tests/sync/hlc.test.mjs — horloge hybride (§ 3.3) : format, comparaison, tick, recv, dépassement du compteur, identifiant d'appareil ; invariants 3 et 4.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createClock, formatT, newDeviceId, parseT } from '../../src/sync/hlc.js';
import { A, B, C, mulberry32 } from './helpers.mjs';

/** Horloge à temps pilotable : `w.now` change à volonté. */
const clockAt = (state, now, deviceId = A) => { const w = { now }; return { w, c: createClock({ deviceId, now: () => w.now, state }) }; };

test('format : 13 chiffres, compteur hexadécimal sur 4, appareil ; parseT relit exactement ce que formatT écrit', () => {
  assert.equal(formatT(1700000000000, 0, 'k3f9a2xq'), '1700000000000.0000.k3f9a2xq');
  assert.equal(formatT(100, 255, A), '0000000000100.00ff.aaaaaaaa');
  assert.deepEqual(parseT('1700000000000.0001.k3f9a2xq'), { wall: 1700000000000, cnt: 1, deviceId: 'k3f9a2xq' });
  for (const bad of ['', 'x', '1700000000000.0000', '170000000000.0000.k3f9a2xq', '1700000000000.000G.k3f9a2xq', '1700000000000.0000.K3F9A2XQ', '1700000000000.0000.short', null, undefined, 42]) assert.equal(parseT(bad), null, String(bad));
});

test('comparaison de chaînes = ordre (horloge, compteur, appareil), sur 2 000 triplets tirés au hasard', () => {
  const rand = mulberry32(11);
  const devices = [A, B, C, 'k3f9a2xq', '00000000'];
  const triples = Array.from({ length: 2000 }, () => [Math.floor(rand() * 9e12), Math.floor(rand() * 0x10000), devices[Math.floor(rand() * devices.length)]]);
  const byTuple = [...triples].sort((x, y) => x[0] - y[0] || x[1] - y[1] || (x[2] < y[2] ? -1 : x[2] > y[2] ? 1 : 0));
  const byString = [...triples].sort((x, y) => { const a = formatT(...x); const b = formatT(...y); return a < b ? -1 : a > b ? 1 : 0; });
  assert.deepEqual(byString, byTuple);
});

test('invariant 4 : tick est strictement croissant, même quand Date.now() stagne puis recule', () => {
  const { w, c } = clockAt({ wall: 0, cnt: 0 }, 5000);
  const seen = [];
  for (const now of [5000, 5000, 5000, 4000, 100, 0, 6000, 6000, 5999, 7000]) { w.now = now; seen.push(c.tick()); }
  seen.forEach((s, i) => { if (i) assert.ok(s > seen[i - 1], `${seen[i - 1]} < ${s}`); });
  assert.equal(seen[0], formatT(5000, 0, A));
  assert.equal(seen[1], formatT(5000, 1, A));
  assert.equal(seen[6], formatT(6000, 0, A));
});

test('recv : les quatre branches de l\'algorithme du § 3.3', () => {
  const cases = [
    ['même horloge locale et distante : compteur = max + 1', { wall: 1000, cnt: 3 }, 500, formatT(1000, 5, B), { wall: 1000, cnt: 6 }],
    ['horloge locale en tête : compteur + 1', { wall: 1000, cnt: 3 }, 500, formatT(900, 9, B), { wall: 1000, cnt: 4 }],
    ['horloge distante en tête : compteur distant + 1', { wall: 1000, cnt: 3 }, 500, formatT(2000, 7, B), { wall: 2000, cnt: 8 }],
    ['temps du système en tête : compteur remis à 0', { wall: 1000, cnt: 3 }, 3000, formatT(2000, 7, B), { wall: 3000, cnt: 0 }],
  ];
  for (const [name, state, now, remote, expected] of cases) {
    const { c } = clockAt(state, now);
    c.recv(remote);
    assert.deepEqual(c.snapshot(), expected, name);
    assert.ok(c.tick() > remote, `${name} : le tick suivant dépasse l'horodatage lu`);
  }
  const { c } = clockAt({ wall: 1000, cnt: 3 }, 500);
  for (const bad of ['', 'n’importe quoi', null, undefined]) c.recv(bad);
  assert.deepEqual(c.snapshot(), { wall: 1000, cnt: 3 }, 'un horodatage illisible est ignoré');
});

test('dépassement du compteur : 0xffff reporte une milliseconde, le format reste à 4 chiffres et l\'ordre est conservé', () => {
  const { c } = clockAt({ wall: 1000, cnt: 0xfffe }, 500);
  assert.equal(c.tick(), formatT(1000, 0xffff, A));
  assert.equal(c.tick(), formatT(1001, 0, A));
  const { c: slow } = clockAt({ wall: 0, cnt: 0 }, 42);
  let prev = slow.tick();
  for (let i = 0; i < 70_000; i += 1) { const next = slow.tick(); assert.ok(next > prev); assert.equal(next.length, prev.length); prev = next; }
  const { c: r } = clockAt({ wall: 1000, cnt: 0xffff }, 500);
  r.recv(formatT(1000, 0xffff, B));
  assert.deepEqual(r.snapshot(), { wall: 1001, cnt: 0 });
  assert.ok(r.tick() > formatT(1000, 0xffff, B));
});

test('identifiant d\'appareil : 8 caractères [0-9a-z], déterministe avec un générateur fixe, refusé s\'il est mal formé', () => {
  const rand = mulberry32(5);
  const ids = Array.from({ length: 200 }, () => newDeviceId(rand));
  for (const id of ids) assert.match(id, /^[0-9a-z]{8}$/);
  assert.equal(new Set(ids).size, 200);
  assert.equal(newDeviceId(mulberry32(5)), ids[0]);
  assert.match(newDeviceId(), /^[0-9a-z]{8}$/);
  for (const bad of ['', 'abc', 'ABCDEFGH', 'abcdefghi', undefined, 12345678]) assert.throws(() => createClock({ deviceId: bad }), TypeError);
});

test('invariant 3 : après avoir lu un horodatage t, toute modification porte un horodatage supérieur à t, même si l\'horloge murale retarde', () => {
  const rand = mulberry32(2024);
  for (let i = 0; i < 2000; i += 1) {
    const { w, c } = clockAt({ wall: Math.floor(rand() * 3000), cnt: Math.floor(rand() * 4) }, Math.floor(rand() * 3000));
    for (let step = 0; step < 6; step += 1) {
      w.now = Math.max(0, w.now + Math.floor(rand() * 400) - 250); // l'horloge murale avance ou recule
      if (rand() < 0.5) {
        const remote = formatT(Math.floor(rand() * 4000), Math.floor(rand() * 5), rand() < 0.5 ? B : C);
        c.recv(remote);
        assert.ok(c.tick() > remote, `tick après recv(${remote})`);
      } else c.tick();
    }
  }
});

test('reprise : une horloge recréée depuis snapshot() ne revient jamais en arrière', () => {
  const { w, c } = clockAt({ wall: 0, cnt: 0 }, 9000);
  const last = [c.tick(), c.tick()].at(-1);
  w.now = 100; // redémarrage avec une horloge système très en retard
  const resumed = createClock({ deviceId: A, now: () => w.now, state: c.snapshot() });
  assert.ok(resumed.tick() > last);
});
