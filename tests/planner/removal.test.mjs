import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { FICTIVE, FICTIVE_F, near, plannerCtx, referenceWorld } from '../helpers.mjs';

const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 1);
const shopMass = (view) => view.shopping.groups.flatMap((g) => g.items).reduce((s, e) => s + e.qty, 0);

test('retrait : facteur et budgets inchangés, apports baissés du repas × facteur, absent du bilan et des courses, aucun écart signalé, rétablir revient à l\'état initial', async () => {
  const w = await referenceWorld();
  for (const profile of [FICTIVE, FICTIVE_F, null]) {
    const ctx = plannerCtx(w, profile);
    for (const seed of SEEDS.slice(0, 8)) {
      const plan = P.generateWeek(ctx, { seed });
      const snap = JSON.stringify(plan);
      const before = P.viewPlan(ctx, plan);
      for (const i of [0, 2, 3, 5]) { // 2 : jour du cheat meal
        const k = Math.min(1, plan.days[i].meals.length - 1);
        const [slot, id] = plan.days[i].meals[k];
        const kcal = before.days[i].items[k].meal.totals.kcal; // le repas lu par viewPlan (quantités retouchées), pas la recette
        const next = P.removeMealAt(plan, i, k);
        const after = P.viewPlan(ctx, next);
        const where = `${profile ? 'profil' : 'sans profil'}, graine ${seed}, jour ${i}`;
        const b = before.days[i];
        const a = after.days[i];
        assert.equal(JSON.stringify(plan), snap, `${where} : planning d'origine inchangé`);
        assert.deepEqual(next.days[i].removed, [[slot, id]], where);
        assert.equal(next.days[i].meals.length, plan.days[i].meals.length - 1, where);
        // le facteur est celui d'avant (il se calcule sur `basis`) ; le total du jour baisse du repas retiré
        assert.equal(a.factor, b.factor, `${where} : facteur`);
        near(assert, a.basis.kcal, b.totals.kcal, 1e-9);
        near(assert, a.totals.kcal, b.totals.kcal - kcal, 1e-6);
        near(assert, a.adjusted.kcal, b.adjusted.kcal - kcal * b.factor, 1e-6);
        // les autres jours et leurs budgets ne bougent pas
        after.days.forEach((d, j) => { near(assert, d.budget ?? 0, before.days[j].budget ?? 0, 1e-6); if (j !== i) assert.deepEqual(d.items, before.days[j].items, `${where} : jour ${j}`); });
        // absent du jour, du bilan, de la liste de courses et de « Ma journée » (items chargés dans « Ma journée » = d.items)
        assert.ok(!a.items.some((it) => it.slot === slot && it.id === id), where);
        near(assert, after.week.total.kcal, before.week.total.kcal - kcal * b.factor, 1e-6);
        assert.ok(shopMass(after) < shopMass(before) || a.cheat, `${where} : liste de courses`);
        // aucun avertissement d'écart ni de créneau vide pour ce jour (le créneau retiré n'est pas « vide »)
        assert.deepEqual(after.warnings.filter((x) => x.day === a.label && ['kcal-gap', 'empty-slot'].includes(x.code)), [], where);
        if (!a.cheat) {
          const bare = P.viewPlan(ctx, { ...next, days: next.days.map((d, j) => (j === i ? { ...d, removed: [] } : d)) });
          assert.ok(bare.warnings.some((x) => x.day === a.label && x.code === 'empty-slot'), `${where} : sans « removed », le créneau serait vide`);
        }
        // rétablir : retour à l'état initial
        assert.deepEqual(P.restoreMealAt(ctx, next, i, 0), plan, `${where} : rétablir`);
        assert.deepEqual(P.viewPlan(ctx, P.restoreMealAt(ctx, next, i, 0)), before, `${where} : lecture après rétablissement`);
      }
    }
  }
});

test('retrait : plusieurs repas, dernier repas d\'un jour, rétablissement dans l\'ordre des créneaux, indices inconnus', async () => {
  const w = await referenceWorld();
  const ctx = plannerCtx(w);
  const plan = P.generateWeek(ctx, { seed: 6 });
  const n = plan.days[3].meals.length;
  let cur = plan;
  for (let k = 0; k < n; k += 1) cur = P.removeMealAt(cur, 3, 0);
  const view = P.viewPlan(ctx, cur);
  assert.deepEqual(cur.days[3].meals, []);
  assert.equal(cur.days[3].removed.length, n);
  assert.equal(view.days[3].items.length, 0);
  assert.equal(view.days[3].totals.kcal, 0);
  assert.equal(view.days[3].adjusted.kcal, 0);
  assert.equal(view.days[3].factor, P.viewPlan(ctx, plan).days[3].factor, 'dernier repas retiré : facteur inchangé');
  assert.deepEqual(view.warnings.filter((x) => x.day === view.days[3].label && ['kcal-gap', 'empty-slot'].includes(x.code)), []);
  // rétablis dans le désordre (le dernier retiré d'abord) : l'ordre des créneaux du jour est retrouvé
  let back = cur;
  for (let k = 0; k < n; k += 1) back = P.restoreMealAt(ctx, back, 3, back.days[3].removed.length - 1);
  assert.deepEqual(back, plan);
  // repas du milieu retiré puis rétabli : il retrouve sa place
  const mid = P.removeMealAt(P.removeMealAt(plan, 3, 1), 3, 1);
  assert.deepEqual(P.restoreMealAt(ctx, P.restoreMealAt(ctx, mid, 3, 1), 3, 0), plan);
  assert.equal(P.removeMealAt(plan, 3, 99), plan);
  assert.equal(P.removeMealAt(plan, 99, 0), plan);
  assert.equal(P.restoreMealAt(ctx, plan, 3, 0), plan);
  assert.equal(P.restoreMealAt(ctx, plan, 99, 0), plan);
});

test('retrait : le repas du cheat meal retiré ne déplace pas les budgets des autres jours ; repas supprimé depuis (introuvable) ignoré dans la base', async () => {
  const w = await referenceWorld();
  const ctx = plannerCtx(w);
  const plan = P.generateWeek(ctx, { seed: 14 });
  const cheat = plan.days.findIndex((d) => d.cheat);
  const before = P.viewPlan(ctx, plan);
  const after = P.viewPlan(ctx, P.removeMealAt(plan, cheat, 0));
  after.days.forEach((d, j) => near(assert, d.budget, before.days[j].budget, 1e-6));
  near(assert, after.week.budgetTotal, before.week.budgetTotal, 1e-6);
  assert.equal(after.days[cheat].factor, 1);
  // un repas retiré qui n'existe plus : ignoré dans `basis`, affiché comme introuvable, sans exception
  const i = 0;
  const [, id] = plan.days[i].meals[1];
  const removed = P.removeMealAt(plan, i, 1);
  const gone = { ...ctx, mealIdx: new Map([...ctx.mealIdx].filter(([k]) => k !== id)), meals: ctx.meals.filter((m) => m.id !== id) };
  const v = P.viewPlan(gone, removed);
  assert.equal(v.days[i].removedItems[0].meal, null);
  near(assert, v.days[i].basis.kcal, v.days[i].totals.kcal, 1e-9);
});
