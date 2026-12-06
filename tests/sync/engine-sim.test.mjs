// tests/sync/engine-sim.test.mjs — trois moteurs, trois horloges décalées, un fournisseur en mémoire partagé, scripts aléatoires de modifications, de coupures et de retours (300 graines).
import test from 'node:test';
import assert from 'node:assert/strict';
import { maxInWindow, simulateEngines } from './engine-sim.mjs';

const SEEDS = 300;

test(`simulation de 3 moteurs, ${SEEDS} graines : mêmes états sur les trois appareils et dans le distant, aucune modification de plus grand horodatage perdue, aucune violation causale, jamais plus de 20 requêtes sur 60 s`, async () => {
  const failures = [];
  let conflicts = 0;
  let requests = 0;
  for (let seed = 1; seed <= SEEDS; seed += 1) {
    const r = await simulateEngines(seed);
    conflicts += r.conflicts;
    requests += r.requests;
    if (!r.converged || !r.oracle || !r.idle || r.violations !== 0 || r.maxPerMin > 20) failures.push({ seed, ...r });
  }
  assert.deepEqual(failures, []);
  assert.ok(conflicts > 0, 'le scénario provoque bien des conflits (sinon il ne prouve rien)');
  assert.ok(requests > SEEDS * 50, 'et beaucoup d\'échanges');
});

test('simulation : déterministe (même graine, mêmes chiffres)', async () => {
  for (const seed of [7, 42]) assert.deepEqual(await simulateEngines(seed), await simulateEngines(seed));
});

test('maxInWindow : fenêtre de 60 s bornes comprises', () => {
  assert.equal(maxInWindow([0, 10, 60_000]), 3);
  assert.equal(maxInWindow([0, 10, 60_001]), 2);
  assert.equal(maxInWindow([]), 0);
});
