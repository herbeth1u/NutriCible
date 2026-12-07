// tests/planner/season-draw-respect.test.mjs : aucun repas hors saison sur les 12 mois, deux profils fictifs.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { mealInSeason } from '../../src/season.js';
import { plannerCtx, world } from '../helpers.mjs';
import { PROFILES, SEEDS, SEEDS_PER_MONTH, MONTHS, mealIds, warns } from './season-draw-helpers.mjs';

test('saison respectée : aucun repas hors saison, aucun créneau vide, aucun avertissement « season », pour chaque mois', async (t) => {
  const w = await world();
  let weeks = 0;
  let warnCount = 0;
  let warnWithoutMonth = 0;
  for (const [name, profile] of Object.entries(PROFILES)) {
    const base = plannerCtx(w, profile);
    for (const seed of SEEDS.slice(0, SEEDS_PER_MONTH)) warnWithoutMonth += P.viewPlan(base, P.generateWeek(base, { seed })).warnings.filter((x) => x.level === 'warn').length;
    for (const month of MONTHS) {
      const ctx = { ...base, month };
      for (const seed of SEEDS.slice(0, SEEDS_PER_MONTH)) {
        const plan = P.generateWeek(ctx, { seed });
        const where = `${name} mois ${month} graine ${seed}`;
        assert.equal(plan.month, month, where);
        for (const id of mealIds(plan)) assert.ok(mealInSeason(w.mealIdx.get(id), month), `${where} : « ${id} » hors saison`);
        const view = P.viewPlan(ctx, plan);
        assert.equal(view.month, month);
        assert.deepEqual(warns(view, 'empty-slot'), [], `${where} : créneau vide`);
        assert.deepEqual(warns(view, 'season'), [], `${where} : avertissement de saison`);
        warnCount += view.warnings.filter((x) => x.level === 'warn').length;
        weeks += 1;
      }
    }
  }
  // Mesure (sans assertion) : avertissements de niveau « warn » avec un mois, et sans mois sur les mêmes graines (référence).
  t.diagnostic(`${weeks} semaines (12 mois × ${SEEDS_PER_MONTH} graines × ${Object.keys(PROFILES).length} profils) : ${warnCount} avertissement(s) « warn » avec mois ; ${warnWithoutMonth} sans mois sur les mêmes graines (attendu : 0)`);
});
