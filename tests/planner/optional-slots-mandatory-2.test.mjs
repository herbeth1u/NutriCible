// tests/planner/optional-slots-mandatory-2.test.mjs : créneaux obligatoires jamais omis, cheat meal inchangé (profils du groupe 2 de MANDATORY_GROUPS).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { plannerCtx, world } from '../helpers.mjs';
import { PROFILES, SEEDS, slotsOfDay, uniform, MANDATORY_GROUPS } from './optional-slots-helpers.mjs';

test('les créneaux obligatoires ne sont jamais omis, un jour de cheat meal est inchangé (semaine type et jours uniformes), profils du groupe 2', async () => {
  const w = await world();
  for (const [name, profile] of Object.entries(PROFILES).filter(([n]) => MANDATORY_GROUPS[1].includes(n))) {
    const ctx = plannerCtx(w, profile);
    for (const seed of SEEDS) {
      const plans = [P.generateWeek(ctx, { seed }), ...['moyenne', 'longue', 'courte', 'repos'].map((t) => uniform(ctx, seed, t))];
      for (const plan of plans) {
        for (const d of plan.days) {
          const planned = P.slotsFor(ctx, d);
          const optional = P.optionalSlots(ctx, d);
          const have = slotsOfDay(d);
          for (const s of planned) if (!optional.includes(s)) assert.equal(have.filter((x) => x === s).length, 1, `${name}, graine ${seed}, ${d.active} kcal actives : « ${s} » obligatoire`);
          if (d.cheat) assert.equal(have[0], 'Repas plaisir');
          else for (const s of have) assert.ok(planned.includes(s), `${name}, graine ${seed} : créneau inattendu « ${s} »`);
          assert.deepEqual(d.removed, [], 'un créneau omis n\'est pas un repas retiré');
        }
      }
    }
  }
});
