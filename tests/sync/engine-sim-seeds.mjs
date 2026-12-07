// tests/sync/engine-sim-seeds.mjs — contrôle d'une plage de graines de la simulation de trois moteurs (engine-sim-1 à 6.test.mjs), pour que les plages tournent en parallèle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateEngines } from './engine-sim.mjs';

/** Plages de graines (bornes comprises) : ensemble, les graines 1 à 300. */
export const RANGES = [[1, 50], [51, 100], [101, 150], [151, 200], [201, 250], [251, 300]];

/** Déclare le test des graines `from` à `to` : états identiques partout, aucune modification perdue ni violation causale, au plus 20 requêtes sur 60 s. */
export function seedRangeTest([from, to]) {
  const count = to - from + 1;
  test(`simulation de 3 moteurs, graines ${from} à ${to} : mêmes états sur les trois appareils et dans le distant, aucune modification de plus grand horodatage perdue, aucune violation causale, jamais plus de 20 requêtes sur 60 s`, async () => {
    const failures = [];
    let conflicts = 0;
    let requests = 0;
    for (let seed = from; seed <= to; seed += 1) {
      const r = await simulateEngines(seed);
      conflicts += r.conflicts;
      requests += r.requests;
      if (!r.converged || !r.oracle || !r.idle || r.violations !== 0 || r.maxPerMin > 20) failures.push({ seed, ...r });
    }
    assert.deepEqual(failures, []);
    assert.ok(conflicts > 0, 'le scénario provoque bien des conflits (sinon il ne prouve rien)');
    assert.ok(requests > count * 50, 'et beaucoup d\'échanges');
  });
}
