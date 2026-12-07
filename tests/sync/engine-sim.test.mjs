// tests/sync/engine-sim.test.mjs — simulation de trois moteurs : plages de graines (300 au total, voir engine-sim-seeds.mjs), déterminisme et fenêtre de requêtes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { maxInWindow, simulateEngines } from './engine-sim.mjs';
import { RANGES } from './engine-sim-seeds.mjs';

test('simulation : les plages couvrent exactement les graines 1 à 300, sans trou ni recouvrement', () => {
  assert.equal(RANGES.length, 3);
  assert.equal(RANGES[0][0], 1);
  for (let i = 1; i < RANGES.length; i += 1) assert.equal(RANGES[i][0], RANGES[i - 1][1] + 1);
  assert.equal(RANGES.at(-1)[1], 300);
});

test('simulation : déterministe (même graine, mêmes chiffres)', async () => {
  for (const seed of [7, 42]) assert.deepEqual(await simulateEngines(seed), await simulateEngines(seed));
});

test('maxInWindow : fenêtre de 60 s bornes comprises', () => {
  assert.equal(maxInWindow([0, 10, 60_000]), 3);
  assert.equal(maxInWindow([0, 10, 60_001]), 2);
  assert.equal(maxInWindow([]), 0);
});
