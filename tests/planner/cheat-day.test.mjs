// tests/planner/cheat-day.test.mjs : jour de cheat meal (lot 3) — bloc « Repas plaisir » seul sous K, complément dès K + completeFrom, facteur sur les repas ajoutés.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { restKcal } from '../../src/calc.js';
import { completeCheatDay } from '../../src/planner/cheat-day.js';
import { completionSlots, SLOT } from '../../src/planner/rules.js';
import { FICTIVE, FICTIVE_F, near, plannerCtx, world } from '../helpers.mjs';

const SEEDS = [1, 7920, 15839, 23758, 31677, 39596];
const week = (cheatDay) => Array.from({ length: 7 }, (_, i) => (i === 2 ? cheatDay : { active: 375, cheat: false }));
const withWeek = (ctx, days) => ({ ...ctx, week: days.map((d, i) => ({ label: ctx.week[i].label, ...d })) });
const cheatIndex = 2;

test('dépense sous le cheat meal : le jour ne contient que le bloc « Repas plaisir », sans complément', async () => {
  const w = await world();
  const base = plannerCtx(w, FICTIVE);
  const rest = restKcal(FICTIVE, w.config.calc);
  const active = 800;
  assert.ok(rest + active < w.config.cheat.kcal, 'précondition : E < K');
  const ctx = withWeek(base, week({ active, cheat: true }));
  for (const seed of SEEDS) {
    const plan = P.generateWeek(ctx, { seed });
    const d = plan.days[cheatIndex];
    assert.deepEqual(d.meals.map(([slot]) => slot), [SLOT.cheat], `graine ${seed}`);
    const view = P.viewPlan(ctx, plan).days[cheatIndex];
    assert.equal(view.cheat, true);
    assert.equal(view.factor, 1, 'aucun repas ajouté : facteur 1');
  }
});

test('écart sous completeFrom (E entre K et K + completeFrom) : rien n\'est ajouté, l\'écart reste visible', async () => {
  const w = await world();
  const base = plannerCtx(w, FICTIVE);
  const rest = restKcal(FICTIVE, w.config.calc);
  const active = Math.ceil(w.config.cheat.kcal - rest) + 20; // E = K + 20 < K + 100
  const E = rest + active;
  assert.ok(E >= w.config.cheat.kcal && E < w.config.cheat.kcal + w.config.cheat.completeFrom);
  const ctx = withWeek(base, week({ active, cheat: true }));
  for (const seed of SEEDS) {
    const plan = P.generateWeek(ctx, { seed });
    assert.deepEqual(plan.days[cheatIndex].meals.map(([slot]) => slot), [SLOT.cheat], `graine ${seed}`);
  }
});

test('dépense ≥ K + completeFrom : des repas complètent le bloc, dans l\'ordre des créneaux, sans dépasser l\'écart', async () => {
  const w = await world();
  let completed = 0;
  for (const profile of [FICTIVE, FICTIVE_F]) {
    const rest = restKcal(profile, w.config.calc);
    const active = Math.ceil(w.config.cheat.kcal + w.config.cheat.completeFrom + 300 - rest); // E ≥ K + 400
    const ctx = withWeek(plannerCtx(w, profile), week({ active, cheat: true }));
    const gap = rest + active - w.config.cheat.kcal;
    const order = completionSlots(ctx, { active, cheat: true });
    assert.equal(order[0], SLOT.effort, 'effort d\'abord');
    for (const seed of SEEDS) {
      const plan = P.generateWeek(ctx, { seed });
      const slots = plan.days[cheatIndex].meals.map(([slot]) => slot);
      assert.equal(slots[0], SLOT.cheat, `graine ${seed} : le bloc reste en tête`);
      assert.equal(slots.filter((s) => s === SLOT.cheat).length, 1);
      const added = slots.slice(1);
      assert.ok(added.length > 0, `graine ${seed} : le jour est complété`);
      assert.ok(added.every((s) => order.includes(s)), `${added} sont des créneaux de complément`);
      assert.equal(new Set(added).size, added.length, 'un repas par créneau');
      const view = P.viewPlan(ctx, plan).days[cheatIndex];
      const addedKcal = view.items.filter((it) => it.slot !== SLOT.cheat).reduce((s, it) => s + it.meal.totals.kcal, 0);
      assert.ok(addedKcal <= gap * (1 - w.config.planner.optionalLast.tol) + 1e-6, `graine ${seed} : ajout ${addedKcal} ≤ écart ${gap}`);
      completed += 1;
    }
  }
  assert.ok(completed >= 12);
});

test('facteur de portion d\'un jour de cheat meal : appliqué aux seuls repas ajoutés, le bloc reste à ×1 ; la demande du jour est atteinte', async () => {
  const w = await world();
  const rest = restKcal(FICTIVE, w.config.calc);
  const active = Math.ceil(w.config.cheat.kcal + 500 - rest);
  const ctx = withWeek(plannerCtx(w, FICTIVE), week({ active, cheat: true }));
  let checked = 0;
  for (const seed of SEEDS) {
    const plan = P.generateWeek(ctx, { seed });
    const view = P.viewPlan(ctx, plan);
    const d = view.days[cheatIndex];
    const block = d.items.filter((it) => it.slot === SLOT.cheat).reduce((s, it) => s + it.meal.totals.kcal, 0);
    const addedRaw = d.items.filter((it) => it.slot !== SLOT.cheat).reduce((s, it) => s + it.meal.totals.kcal, 0);
    near(assert, block, w.config.cheat.kcal, 1e-6);
    near(assert, d.adjusted.kcal, block + addedRaw * d.factor, 1e-6);
    if (d.factor > 0.5 && d.factor < 2) {
      near(assert, d.adjusted.kcal, d.budget, 0.011 * d.budget + 2);
      checked += 1;
    }
  }
  assert.ok(checked >= 3, `${checked} jours ramenés sur leur budget`);
});

test('bloc cheat retiré : le jour garde ses compléments, le budget des autres jours ne bouge pas', async () => {
  const w = await world();
  const rest = restKcal(FICTIVE, w.config.calc);
  const active = Math.ceil(w.config.cheat.kcal + 400 - rest);
  const ctx = withWeek(plannerCtx(w, FICTIVE), week({ active, cheat: true }));
  const plan = P.generateWeek(ctx, { seed: 4 });
  const before = P.viewPlan(ctx, plan);
  const after = P.viewPlan(ctx, P.removeMealAt(plan, cheatIndex, 0));
  assert.deepEqual(after.days.map((d) => d.budget), before.days.map((d) => d.budget));
  assert.equal(after.days[cheatIndex].items.length, before.days[cheatIndex].items.length - 1);
});

test('le complément est déterministe et ne touche qu\'au jour de cheat meal (les autres jours restent intacts)', async () => {
  const w = await world();
  const rest = restKcal(FICTIVE, w.config.calc);
  const ctx = withWeek(plannerCtx(w, FICTIVE), week({ active: Math.ceil(w.config.cheat.kcal + 500 - rest), cheat: true }));
  for (const seed of SEEDS.slice(0, 3)) {
    const plan = P.generateWeek(ctx, { seed });
    assert.ok(plan.days[cheatIndex].meals.length > 1);
    const bare = JSON.parse(JSON.stringify(plan));
    bare.days[cheatIndex].meals = bare.days[cheatIndex].meals.filter(([slot]) => slot === SLOT.cheat);
    completeCheatDay(ctx, bare, cheatIndex);
    assert.deepEqual(bare.days[cheatIndex].meals, plan.days[cheatIndex].meals, `graine ${seed} : même complément`);
    assert.deepEqual(bare.days.filter((_, i) => i !== cheatIndex), plan.days.filter((_, i) => i !== cheatIndex));
  }
});

test('sans profil : un jour de cheat meal ne porte que son bloc (pas de dépense pour compléter)', async () => {
  const w = await world();
  const ctx = withWeek(plannerCtx(w, null), week({ active: 1500, cheat: true }));
  const plan = P.generateWeek(ctx, { seed: 3 });
  assert.deepEqual(plan.days[cheatIndex].meals.map(([slot]) => slot), [SLOT.cheat]);
});
