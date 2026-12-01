import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../src/calc.js';
import * as P from '../../src/planner.js';
import { FICTIVE, FICTIVE_F, near, plannerCtx, tuneCtx, world } from '../helpers.mjs';

const SEEDS = Array.from({ length: 30 }, (_, i) => i * 7919 + 1);
/** Un jour retouché de la semaine, avec le planning, ou null. */
function tweakedDay(ctx, seeds = SEEDS) {
  for (const seed of seeds) {
    const plan = P.generateWeek(ctx, { seed });
    const i = plan.days.findIndex((d) => d.tweaks?.length);
    if (i >= 0) return { plan, i, seed };
  }
  return null;
}

test('indépendance des jours : regenerateDay, setDayActive et setDayCheat laissent intacts meals et tweaks des autres jours', async () => {
  const w = await world();
  const ctx = tuneCtx(plannerCtx(w, FICTIVE), true);
  for (const seed of SEEDS.slice(0, 5)) {
    const plan = P.generateWeek(ctx, { seed });
    for (const i of [0, 3, 5]) {
      const snap = JSON.stringify(plan);
      const regen = P.regenerateDay(ctx, plan, i, { seed: 99 + i });
      assert.equal(JSON.stringify(plan), snap, 'le planning d\'origine n\'est pas modifié');
      plan.days.forEach((d, j) => { if (j !== i) assert.deepEqual(regen.days[j], d, `jour ${j}`); });
      const changed = P.setDayActive(ctx, plan, i, plan.days[i].active === 0 ? 375 : 0, { seed: 7 });
      plan.days.forEach((d, j) => { if (j !== i) assert.deepEqual(changed.days[j], d, `jour ${j}`); });
      const cheat = P.setDayCheat(ctx, plan, i, !plan.days[i].cheat, { seed: 7 });
      plan.days.forEach((d, j) => { if (j !== i) assert.deepEqual(cheat.days[j], d, `jour ${j} (cheat)`); });
    }
  }
});

test('régénération : les retouches du jour sont recalculées de zéro pour le nouveau tirage', async () => {
  const w = await world();
  const ctx = tuneCtx(plannerCtx(w, FICTIVE_F), true);
  const { plan, i } = tweakedDay(ctx);
  const regen = P.regenerateDay(ctx, plan, i, { seed: 4242 });
  const day = regen.days[i];
  for (const [slot, id] of (day.tweaks ?? []).map((t) => t.slice(0, 2))) assert.ok(day.meals.some(([s, m]) => s === slot && m === id), 'les retouches portent sur les nouveaux repas');
  const again = P.regenerateDay(ctx, plan, i, { seed: 4242 });
  assert.deepEqual(again.days[i], day, 'même graine, mêmes repas, mêmes retouches');
});

test('retrait puis rétablissement : facteur de départ et quantités des autres repas inchangés, vue identique après rétablissement', async () => {
  const w = await world();
  const ctx = tuneCtx(plannerCtx(w, FICTIVE_F), true);
  let checked = 0;
  for (const seed of SEEDS.slice(0, 12)) {
    const plan = P.generateWeek(ctx, { seed });
    const before = P.viewPlan(ctx, plan);
    plan.days.forEach((d, i) => {
      if (!d.tweaks?.length) return;
      const [slot, id] = d.tweaks[0];
      const k = d.meals.findIndex(([s, m]) => s === slot && m === id);
      const next = P.removeMealAt(plan, i, k);
      assert.deepEqual(next.days[i].tweaks, d.tweaks, 'les retouches du repas retiré sont conservées');
      const after = P.viewPlan(ctx, next);
      assert.equal(after.days[i].base, before.days[i].base, 'facteur de départ');
      assert.equal(after.days[i].factor, before.days[i].factor);
      before.days[i].items.forEach((it, j) => { if (j !== k) assert.deepEqual(after.days[i].items[j > k ? j - 1 : j].meal.lines, it.meal.lines, 'quantités des autres repas'); });
      assert.ok(after.days[i].removedItems[0].tweaks, 'le repas retiré reste retouché');
      assert.deepEqual(P.viewPlan(ctx, P.restoreMealAt(ctx, next, i, 0)), before);
      checked += 1;
    });
  }
  assert.ok(checked >= 8, `${checked} retraits vérifiés`);
});

test('remplacement : les retouches de l\'ancien repas disparaissent, celles des autres restent, le nouveau repas n\'a aucun champ tweaks', async () => {
  const w = await world();
  const ctx = tuneCtx(plannerCtx(w, FICTIVE_F), true);
  let checked = 0;
  for (const seed of SEEDS) {
    const plan = P.generateWeek(ctx, { seed });
    plan.days.forEach((d, i) => {
      if ((d.tweaks ?? []).length < 2) return;
      const [slot, id] = d.tweaks[0];
      const k = d.meals.findIndex(([s, m]) => s === slot && m === id);
      const others = d.tweaks.filter(([s, m]) => !(s === slot && m === id));
      if (!others.length) return;
      const candidate = ctx.meals.find((m) => !m.incomplete && m.category === slot && !d.meals.some(([, mid]) => mid === m.id));
      const viaIndex = P.replacePlanMealAt(plan, i, k, candidate.id);
      const viaId = P.replacePlanMeal(plan, i, id, candidate.id);
      for (const next of [viaIndex, viaId]) {
        assert.deepEqual(next.days[i].tweaks, others);
        const item = P.viewPlan(ctx, next).days[i].items[k];
        assert.equal(item.id, candidate.id);
        assert.ok(!('tweaks' in item), 'le nouveau repas n\'a aucun champ tweaks');
        assert.equal(item.meal, candidate);
      }
      checked += 1;
    });
  }
  assert.ok(checked >= 3, `${checked} remplacements vérifiés`);
  // dernier repas retouché remplacé : la clé disparaît
  const one = tweakedDay(ctx);
  const d = one.plan.days[one.i];
  const only = d.tweaks.filter(([s, m]) => s === d.tweaks[0][0] && m === d.tweaks[0][1]);
  const single = { ...one.plan, days: one.plan.days.map((x, j) => (j === one.i ? { ...x, tweaks: only } : x)) };
  const k = d.meals.findIndex(([s, m]) => s === only[0][0] && m === only[0][1]);
  const cand = ctx.meals.find((m) => !m.incomplete && m.category === only[0][0] && !d.meals.some(([, mid]) => mid === m.id));
  assert.ok(!('tweaks' in P.replacePlanMealAt(single, one.i, k, cand.id).days[one.i]));
});

test('annulation : clonePlan copie les retouches en profondeur (aucune référence partagée)', async () => {
  const w = await world();
  const ctx = tuneCtx(plannerCtx(w, FICTIVE_F), true);
  const { plan, i } = tweakedDay(ctx);
  const k = 0;
  const next = P.removeMealAt(plan, i, k);
  assert.notEqual(next.days[i].tweaks, plan.days[i].tweaks);
  next.days[i].tweaks[0][4] = 1;
  assert.notEqual(plan.days[i].tweaks[0][4], 1, 'modifier la copie ne touche pas l\'original');
});

test('liste de courses : un aliment retouché cumule les quantités retouchées × facteur du jour', async () => {
  const w = await world();
  const ctx = tuneCtx(plannerCtx(w, FICTIVE), true);
  let checked = 0;
  for (const seed of SEEDS.slice(0, 10)) {
    const plan = P.generateWeek(ctx, { seed });
    const view = P.viewPlan(ctx, plan);
    const expected = new Map();
    for (const d of view.days) for (const it of d.items) for (const l of it.meal?.lines ?? []) {
      if (l.missing || !l.food) continue;
      let q = l.qty * d.factor;
      if (l.kind === 'food' && C.isConvertible(l.food)) q = C.convertQty(l.food, q, l.food.state, 'cru');
      expected.set(l.id, (expected.get(l.id) ?? 0) + q);
    }
    for (const g of view.shopping.groups) for (const e of g.items) near(assert, e.qty, expected.get(e.id), 1e-6);
    for (const id of new Set(plan.days.flatMap((d) => (d.tweaks ?? []).map((t) => t[3])))) {
      const shop = view.shopping.groups.flatMap((g) => g.items).find((e) => e.id === id);
      assert.ok(shop, `${id} dans la liste de courses`);
      let recipeQty = 0; // ce que donnerait la recette de base, sans retouche
      for (const d of view.days) for (const it of d.items) for (const l of ctx.mealIdx.get(it.id)?.lines ?? []) {
        if (l.id !== id) continue;
        recipeQty += l.food && C.isConvertible(l.food) ? C.convertQty(l.food, l.qty * d.factor, l.food.state, 'cru') : l.qty * d.factor;
      }
      if (Math.abs(shop.qty - recipeQty) > 1e-6) checked += 1; // la liste suit bien les quantités retouchées, pas la recette
    }
  }
  assert.ok(checked > 10, `${checked} aliments dont la quantité d'achat suit la retouche`);
});
