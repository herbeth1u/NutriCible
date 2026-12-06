// tests/sync/limiter.test.mjs — plafond de requêtes (invariant 10) et recul exponentiel (§ 5.2, § 5.4).
import test from 'node:test';
import assert from 'node:assert/strict';
import { backoffMs, createLimiter } from '../../src/sync/limiter.js';
import { mulberry32 } from './helpers.mjs';

const clockAt = (start = 1_000_000) => { let t = start; return { now: () => t, set: (v) => { t = v; }, add: (d) => { t += d; } }; };

test('plafond : 20 requêtes sans attente, la 21e attend plus de 60 s après la première', () => {
  const c = clockAt();
  const limiter = createLimiter({ now: c.now });
  for (let i = 0; i < 20; i += 1) assert.equal(limiter.reserve('read'), 0, `requête ${i + 1}`);
  assert.equal(limiter.reserve('read'), 60_001);
  assert.equal(limiter.reserve('read'), 60_001, 'la 22e suit la 21e (créneaux dans l\'ordre), 20 de plus restent permises ensuite');
});

test('plafond : la fenêtre glisse, les créneaux anciens ne comptent plus', () => {
  const c = clockAt();
  const limiter = createLimiter({ now: c.now, maxPerMin: 3 });
  assert.deepEqual([limiter.reserve('read'), limiter.reserve('read'), limiter.reserve('read')], [0, 0, 0]);
  c.add(60_001);
  assert.equal(limiter.reserve('read'), 0, 'plus d\'un minute plus tard : libre');
  c.add(10_000);
  assert.deepEqual([limiter.reserve('read'), limiter.reserve('read')], [0, 0]);
  assert.equal(limiter.reserve('read'), 60_001 - 10_000, 'la 4e du lot attend la fin de la fenêtre de la première');
});

test('écriture : deux écritures sont espacées d\'au moins MIN_WRITE_GAP_MS, une lecture n\'est pas retardée par l\'écart', () => {
  const c = clockAt();
  const limiter = createLimiter({ now: c.now });
  assert.equal(limiter.reserve('write'), 0);
  assert.equal(limiter.reserve('write'), 1_000);
  c.add(400);
  assert.equal(limiter.reserve('write'), 1_600, 'l\'écart se compte depuis la dernière écriture réservée (à t + 1 000)');
  const reads = createLimiter({ now: c.now });
  reads.reserve('write');
  assert.equal(reads.reserve('read'), 0);
});

test('plafond : paramètres et type invalides refusés', () => {
  const c = clockAt();
  assert.throws(() => createLimiter({}), TypeError);
  assert.throws(() => createLimiter({ now: c.now, maxPerMin: 0 }), TypeError);
  assert.throws(() => createLimiter({ now: c.now }).reserve('delete'), TypeError);
});

// Invariant 10 : sur 10 minutes simulées d'activité intense (lectures et écritures au plus vite), jamais plus de 20 requêtes sur 60 s glissantes.
test('invariant 10 : 10 minutes d\'activité intense, jamais plus de 20 requêtes sur 60 s glissantes (bornes comprises), écritures espacées de 1 000 ms', () => {
  const c = clockAt(0);
  const rand = mulberry32(10);
  const limiter = createLimiter({ now: c.now });
  const issued = [];
  const writes = [];
  while (c.now() < 600_000) {
    const kind = rand() < 0.35 ? 'write' : 'read';
    c.add(limiter.reserve(kind)); // on attend, puis on émet
    issued.push(c.now());
    if (kind === 'write') writes.push(c.now());
    c.add(Math.floor(rand() * 300));
  }
  assert.ok(issued.length > 100, 'l\'activité est bien intense');
  for (let i = 0, j = 0; i < issued.length; i += 1) {
    while (issued[i] - issued[j] > 60_000) j += 1;
    assert.ok(i - j + 1 <= 20, `${i - j + 1} requêtes dans [${issued[j]}, ${issued[i]}]`);
  }
  for (let i = 1; i < writes.length; i += 1) assert.ok(writes[i] - writes[i - 1] >= 1_000, `écritures à ${writes[i - 1]} et ${writes[i]}`);
});

// Recul (§ 5.4) : min(2 000 × 2^(n−1), 300 000) × (1 + (2 × random − 1) × 0,2).
test('recul : valeurs exactes avec random = 0,5, puis plafond à 300 000', () => {
  const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 25, 2_000].map((n) => backoffMs(n, () => 0.5));
  assert.deepEqual(values, [2_000, 4_000, 8_000, 16_000, 32_000, 64_000, 128_000, 256_000, 300_000, 300_000, 300_000, 300_000]);
});

test('recul : gigue extrême de ±20 %, appliquée aussi au plafond', () => {
  assert.equal(backoffMs(1, () => 0), 1_600);
  assert.equal(backoffMs(1, () => 1), 2_400);
  assert.equal(backoffMs(3, () => 0), 6_400);
  assert.equal(backoffMs(9, () => 0), 240_000);
  assert.equal(backoffMs(9, () => 1), 360_000);
  const rand = mulberry32(5);
  for (let n = 1; n <= 12; n += 1) {
    const base = Math.min(2_000 * 2 ** (n - 1), 300_000);
    for (let k = 0; k < 50; k += 1) { const v = backoffMs(n, rand); assert.ok(v >= base * 0.8 - 1 && v <= base * 1.2 + 1, `n=${n} : ${v}`); }
  }
});

test('recul : un rang inférieur à 1 vaut 1, et le limiteur expose la même fonction', () => {
  assert.equal(backoffMs(0, () => 0.5), 2_000);
  assert.equal(backoffMs(-3, () => 0.5), 2_000);
  assert.equal(createLimiter({ now: () => 0 }).backoffMs(2, () => 0.5), 4_000);
});
