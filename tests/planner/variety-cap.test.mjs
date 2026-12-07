// tests/planner/variety-cap.test.mjs : plafond par repas, jamais deux fois le même jour, plancher de repas distincts, pour tous les profils.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { plannerCtx, ordinaryWorld } from '../helpers.mjs';
import { PROFILES, SEEDS, assertVariety } from './variety-helpers.mjs';

test('variété : plafond par repas, jamais deux fois le même jour, plancher de repas distincts, pour tous les profils fictifs', async () => {
  const w = await ordinaryWorld();
  let withRepeat = 0;
  let weeks = 0;
  for (const [name, profile] of Object.entries(PROFILES)) {
    const ctx = plannerCtx(w, profile);
    for (const seed of SEEDS) {
      const plan = P.generateWeek(ctx, { seed });
      assertVariety(plan, w.config, `${name}, graine ${seed}`);
      const regular = plan.days.filter((d) => !d.cheat).flatMap((d) => d.meals.map(([, id]) => id));
      assert.ok(regular.length - new Set(regular).size <= P.varietyBudget(ctx, plan.days), `${name}, graine ${seed} : budget de répétitions dépassé`);
      if (regular.length > new Set(regular).size) withRepeat += 1;
      weeks += 1;
    }
  }
  assert.ok(withRepeat > weeks / 2, `un repas revient dans la plupart des semaines (${withRepeat} sur ${weeks})`);
});
