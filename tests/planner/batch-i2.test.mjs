// tests/planner/batch-i2.test.mjs : invariant I2 des plats en plusieurs fois, 500 semaines (4 niveaux de calories actives × 125 graines). Un seul fichier : l'assertion finale porte sur les 500 semaines.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { SLOT, KCAL, week, codes, setup, partsIn } from './batch-helpers.mjs';

test('I2 : 500 semaines, un plat en parts apparaît 0 ou batchParts fois, sur des jours ordinaires distincts, au même créneau', async () => {
  const { ctx } = await setup({ batch: { weekChance: 1, maxPerWeek: 2 }, extra: [['fic-2', 2], ['fic-3', 3], ['fic-6', 6]] });
  const seen = new Set();
  let weeks = 0;
  for (const active of KCAL) {
    for (let seed = 1; seed <= 125; seed += 1) {
      const plan = P.generateWeek(ctx, { seed, days: week(active) });
      weeks += 1;
      const packs = partsIn(ctx, plan);
      for (const [id, list] of Object.entries(packs)) {
        const n = ctx.mealIdx.get(id).batchParts;
        assert.equal(list.length, n, `${id}, graine ${seed}, ${active} kcal`);
        assert.equal(new Set(list.map((x) => x.day)).size, n, 'jours distincts');
        assert.equal(new Set(list.map((x) => x.slot)).size, 1, 'même créneau');
        assert.equal(list[0].slot, SLOT);
        assert.ok(list.every((x) => !plan.days[x.day].cheat));
        seen.add(id);
      }
      assert.ok(!codes(P.viewPlan(ctx, plan)).includes('batch'), 'aucun avertissement batch sur un planning généré');
    }
  }
  assert.equal(weeks, 500);
  assert.deepEqual([...seen].sort(), ['fic-2', 'fic-3', 'fic-6'], 'chaque plat est tiré au moins une fois sur les 500 semaines');
});
