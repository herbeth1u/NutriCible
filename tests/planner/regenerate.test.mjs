// tests/planner/regenerate.test.mjs : regénération d'un jour (regenerateDay) : règles tenues, légumineuses, reproductibilité, saumon.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { FICTIVE, plannerCtx, rulesWarnings, world } from '../helpers.mjs';

const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 1);
const codes = (view) => view.warnings.map((x) => x.code);
/** Repas à légumineuses d'un planning lu par viewPlan : nombre total et nombre de jours distincts. */
const legumes = (view, config) => {
  const perDay = view.days.map((d) => d.items.filter((it) => it.meal && P.isLegume(it.meal, config)).length);
  return { meals: perDay.reduce((a, b) => a + b, 0), days: perDay.filter((n) => n > 0).length };
};

test('regenerateDay : seul le jour change, les règles de la semaine restent tenues', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  for (const seed of SEEDS.slice(0, 20)) {
    const plan = P.generateWeek(ctx, { seed });
    for (const i of [0, 1, 3, 4, 5, 6]) {
      const next = P.regenerateDay(ctx, plan, i, { seed: seed + 100 + i });
      assert.deepEqual(next.days.filter((_, j) => j !== i), plan.days.filter((_, j) => j !== i), `jour ${i} : les autres ne bougent pas`);
      assert.equal(next.days[i].seed, seed + 100 + i);
      assert.deepEqual([next.days[i].active, next.days[i].cheat], [plan.days[i].active, plan.days[i].cheat]);
      assert.deepEqual(rulesWarnings(P.viewPlan(ctx, next)), [], `graine ${seed}, jour ${i}`);
    }
  }
});

test('regenerateDay : le minimum de repas à légumineuses reste tenu pour chaque jour regénéré, cheat meal compris', async () => {
  const w = await world();
  const min = w.config.planner.rules.minLegumeMeals;
  for (const profile of [FICTIVE, null]) {
    const ctx = plannerCtx(w, profile);
    for (const seed of SEEDS.slice(0, 20)) {
      const plan = P.generateWeek(ctx, { seed });
      for (let i = 0; i < plan.days.length; i += 1) {
        for (const k of [0, 1]) {
          const view = P.viewPlan(ctx, P.regenerateDay(ctx, plan, i, { seed: seed + 31 * k + i }));
          assert.ok(legumes(view, w.config).meals >= min, `graine ${seed}, jour ${i}`);
          assert.ok(!codes(view).includes('legume'), `graine ${seed}, jour ${i}`);
        }
      }
    }
  }
});

test('regenerateDay : reproductible avec une graine, graine suivante dérivée sinon, jour fixe : un autre cheat meal ou le même', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const plan = P.generateWeek(ctx, { seed: 77 });
  assert.deepEqual(P.regenerateDay(ctx, plan, 5, { seed: 1 }), P.regenerateDay(ctx, plan, 5, { seed: 1 }));
  const auto = P.regenerateDay(ctx, plan, 5);
  assert.equal(auto.days[5].seed, P.mixSeed(plan.days[5].seed, 1));
  assert.deepEqual(auto, P.regenerateDay(ctx, plan, 5));
  const cheat = P.regenerateDay(ctx, plan, 2, { seed: 3 });
  assert.equal(cheat.days[2].meals.length, 1);
  assert.equal(P.regenerateDay(ctx, plan, 99), plan, 'jour inconnu : rien ne change');
});

test('regenerateDay : le saumon de la semaine ne disparaît pas quand on regénère le seul jour qui en avait', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const sal = (id) => P.isSalmon(ctx.mealIdx.get(id), w.config);
  let checked = 0;
  for (const seed of SEEDS.slice(0, 20)) {
    const plan = JSON.parse(JSON.stringify(P.generateWeek(ctx, { seed })));
    const first = plan.days.findIndex((d) => d.meals.some(([, id]) => sal(id)));
    if (first < 0) continue;
    // un repas au saumon peut revenir : on le remplace partout ailleurs par un repas du même créneau
    plan.days.forEach((d, i) => {
      if (i === first) return;
      d.meals = d.meals.map(([slot, id]) => {
        if (!sal(id)) return [slot, id];
        const other = ctx.meals.find((m) => m.category === slot && !m.cheat && !P.isSalmon(m, w.config));
        return [slot, other ? other.id : id];
      });
    });
    const only = P.viewPlan(ctx, plan).days.filter((d) => d.items.some((it) => P.isSalmon(it.meal, w.config)));
    if (only.length !== 1) continue;
    for (let k = 0; k < 4; k += 1) {
      const next = P.regenerateDay(ctx, plan, only[0].index, { seed: seed + k });
      assert.ok(!codes(P.viewPlan(ctx, next)).includes('salmon'), `graine ${seed}`);
    }
    checked += 1;
  }
  assert.ok(checked > 0, 'au moins un cas de saumon unique rencontré');
});
