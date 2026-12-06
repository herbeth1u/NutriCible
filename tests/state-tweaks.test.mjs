// tests/state-tweaks.test.mjs : retouches de quantités de « Ma journée » (relecture, withMeal, withGlobal, itemsFromPlanDay, replaceInDay).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/calc.js';
import * as P from '../src/planner.js';
import { effectiveFactor, emptyDay, itemsFromPlanDay, sanitizeDay, withGlobal, withMeal, withOwn, withoutOwn } from '../src/day.js';
import { tweakedMeal, tweakLimits } from '../src/tweaks.js';
import { FICTIVE, FICTIVE_F, near, plannerCtx, tuneCtx, world } from './helpers.mjs';

// ------------------------------------------------------------------ « Ma journée » : retouches de quantités
test('retouches de « Ma journée » : valides conservées, invalides et doublons écartés, plafond de 5 lignes sur la journée, clé absente quand vide', () => {
  const it = (meal, tweaks) => ({ meal, base: 1, tweaks });
  const raw = { active: 375, cheat: false, global: 1, items: [
    it('a', [[0, 'x', 120.456], [0, 'x', 99], [1, 'y', 80], [-1, 'x', 5], [1.5, 'x', 5], [2, '', 5], [3, 'x', 0], [4, 'x', NaN], [5, 'x', '9'], [6, 'x', 20000], 'z', [7, 'x']]),
    it('b', [[0, 'x', 10], [1, 'x', 11], [2, 'x', 12], [3, 'x', 13]]),
    it('c', [[0, 'x', 10]]),
    it('d', []),
    { meal: 'e', base: 1 },
  ] };
  const d = sanitizeDay(raw);
  assert.deepEqual(d.items[0].tweaks, [[0, 'x', 120.46], [1, 'y', 80]]);
  assert.deepEqual(d.items[1].tweaks, [[0, 'x', 10], [1, 'x', 11], [2, 'x', 12]], 'au plus 5 lignes sur toute la journée');
  assert.ok(!('tweaks' in d.items[2]), '6ᵉ ligne écartée');
  assert.ok(!('tweaks' in d.items[3]), 'jamais []');
  assert.ok(!('tweaks' in d.items[4]));
  assert.deepEqual(sanitizeDay(JSON.parse(JSON.stringify(d))), d, 'idempotence');
  assert.equal(sanitizeDay(raw, { maxTweaks: 2 }).items.flatMap((x) => x.tweaks ?? []).length, 2);
  assert.equal(sanitizeDay(raw, { maxTweaks: undefined }).items.flatMap((x) => x.tweaks ?? []).length, 5, 'plafond de 5 par défaut');
  assert.deepEqual(sanitizeDay({ active: 375, items: [{ meal: 'a', base: 1, tweaks: 'non' }] }).items, [{ meal: 'a', base: 1 }]);
});

test('retouches de « Ma journée » : withMeal supprime les retouches de l\'item ; withGlobal, withOwn et withoutOwn les conservent', () => {
  const day = { ...emptyDay(), items: [{ meal: 'a', base: 1, tweaks: [[0, 'x', 120]] }, { meal: 'b', base: 1, tweaks: [[1, 'y', 80]] }] };
  const swapped = withMeal(day, 0, 'c');
  assert.deepEqual(swapped.items[0], { meal: 'c', base: 1 });
  assert.deepEqual(swapped.items[1], day.items[1]);
  assert.deepEqual(withMeal({ ...day, items: [{ meal: 'a', base: 1, own: 1.5, tweaks: [[0, 'x', 1]] }] }, 0, 'c').items[0], { meal: 'c', base: 1, own: 1.5 }, 'le facteur propre est gardé');
  assert.deepEqual(withGlobal(day, 1.2).items.map((it) => it.tweaks), [[[0, 'x', 120]], [[1, 'y', 80]]]);
  assert.deepEqual(withOwn(day, 0, 1.5).items[0].tweaks, [[0, 'x', 120]]);
  assert.deepEqual(withoutOwn(withOwn(day, 0, 1.5), 0).items[0].tweaks, [[0, 'x', 120]]);
});

test('« Ajouter à Ma journée » : itemsFromPlanDay reprend les retouches valides et les totaux de Ma journée sont ceux du planning (à 1e-9), avec ou sans retouche', async () => {
  const w = await world();
  const limits = tweakLimits(w.config);
  let withTweaks = 0;
  let without = 0;
  for (const profile of [FICTIVE, FICTIVE_F]) {
    const ctx = tuneCtx(plannerCtx(w, profile), true);
    for (const seed of [1, 7920, 15839, 23758]) {
      for (const c of [ctx, tuneCtx(ctx, false)]) {
        const plan = P.generateWeek(c, { seed });
        const view = P.viewPlan(c, plan);
        view.days.forEach((d, i) => {
          const items = itemsFromPlanDay(d);
          assert.equal(items.length, d.items.filter((it) => it.meal && !it.meal.incomplete).length, 'repas retirés non ajoutés');
          items.forEach((row, k) => { assert.equal(row[1], 1); assert.equal(row.length === 3, !!d.items[k].tweaks?.length, 'troisième élément seulement si retouché'); });
          // même lecture que le store : repas retouché par les retouches de l'item, facteur du jour en facteur global
          const mine = { ...emptyDay(), global: d.factor, items: items.map(([meal, base, tweaks]) => ({ meal, base, ...(tweaks ? { tweaks } : {}) })) };
          const totals = C.dayTotals(mine.items.map((it) => ({ meal: it.meal, factor: effectiveFactor(it, mine.global), resolved: it.tweaks ? tweakedMeal(c.mealIdx.get(it.meal), it.tweaks, limits) : undefined })), c.mealIdx).totals;
          for (const k of C.MACRO_KEYS) near(assert, totals[k], d.adjusted[k], 1e-9);
          if (items.some((r) => r.length === 3)) withTweaks += 1; else without += 1;
          // sans la retouche dans l'item, on retrouverait la recette : les totaux ne coïncideraient plus
          if (items.some((r) => r.length === 3) && d.factor !== 0) {
            const plain = C.dayTotals(mine.items.map((it) => ({ meal: it.meal, factor: effectiveFactor(it, mine.global) })), c.mealIdx).totals;
            assert.ok(Math.abs(plain.kcal - d.adjusted.kcal) > 1e-6);
          }
        });
      }
    }
  }
  assert.ok(withTweaks > 10 && without > 10, `${withTweaks} jours retouchés, ${without} sans retouche`);
});

test('« Ma journée » : replaceInDay (withMeal) supprime les retouches de l\'item remplacé', () => {
  const day = { ...emptyDay(), items: [{ meal: 'a', base: 1, own: 1.2, tweaks: [[0, 'x', 120]] }] };
  const next = withMeal(day, 0, 'variante');
  assert.equal(next.items[0].meal, 'variante');
  assert.ok(!('tweaks' in next.items[0]));
  assert.equal(day.items[0].tweaks.length, 1, 'l\'original n\'est pas modifié');
});
