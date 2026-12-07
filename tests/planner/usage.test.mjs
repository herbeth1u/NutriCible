// tests/planner/usage.test.mjs : `foodUsage` (modale « Où est-il ? ») — accord avec la liste de courses (invariants 3.7), exclusions, lignes multiples, ingrédient interne.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../src/calc.js';
import * as P from '../../src/planner.js';
import { FICTIVE, near, plannerCtx, referenceWorld } from '../helpers.mjs';

const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);
const entries = (view) => view.shopping.groups.flatMap((g) => g.items);

/** Vérifie les invariants 3.7 entre la liste de courses et `foodUsage` d'une semaine lue. */
function checkAgainstList(view, label) {
  for (const e of entries(view)) {
    const rows = P.foodUsage(view.days, e.id);
    near(assert, rows.reduce((n, r) => n + r.qty, 0), e.qty, 1e-6);
    assert.equal(e.uses, rows.length, `${label} : uses de ${e.id}`);
    assert.equal(e.kind, e.type === P.RECIPE_GROUP ? 'internal' : 'food');
    for (const r of rows) assert.ok(!r.meal.cheat && !r.meal.incomplete, `${label} : repas exclu dans ${e.id}`);
  }
}

test('foodUsage : la somme des quantités vaut celle de la liste et uses vaut le nombre de lignes, sur 30 graines', async () => {
  const w = await referenceWorld();
  const ctx = plannerCtx(w, FICTIVE);
  for (const seed of SEEDS) {
    const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed }));
    checkAgainstList(view, `graine ${seed}`);
  }
});

test('foodUsage : lignes triées par jour puis par rang, avec le jour, le créneau et les kcal à la portion du jour', async () => {
  const w = await referenceWorld();
  const ctx = plannerCtx(w, FICTIVE);
  const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed: 14 }));
  const rows = P.foodUsage(view.days, 'riz-complet');
  assert.equal(rows.length, 8);
  assert.deepEqual(rows.map((r) => [r.dayIndex, r.mealIndex]), [...rows.map((r) => [r.dayIndex, r.mealIndex])].sort((a, b) => a[0] - b[0] || a[1] - b[1]));
  for (const r of rows) {
    const d = view.days[r.dayIndex];
    const it = d.items[r.mealIndex];
    assert.equal(r.dayLabel, d.label);
    assert.equal(r.slot, it.slot);
    assert.equal(r.mealId, it.meal.id);
    near(assert, r.kcal, it.meal.totals.kcal * d.factor, 1e-9);
    assert.equal(r.tweaked, !!it.tweaks);
    assert.ok(r.lines.length >= 1 && r.lines.every((l) => it.meal.lines[l.lineIndex].id === 'riz-complet'));
  }
});

test('foodUsage : un repas retiré n\'apparaît plus, ni dans la modale ni dans la liste ; le rétablir le fait revenir', async () => {
  const w = await referenceWorld();
  const ctx = plannerCtx(w, FICTIVE);
  const plan = P.generateWeek(ctx, { seed: 14 });
  const view = P.viewPlan(ctx, plan);
  const [first] = P.foodUsage(view.days, 'noix');
  const after = P.viewPlan(ctx, P.removeMealAt(plan, first.dayIndex, first.mealIndex));
  const rows = P.foodUsage(after.days, 'noix');
  assert.equal(rows.length, 7);
  assert.ok(!rows.some((r) => r.dayIndex === first.dayIndex && r.slot === first.slot && r.mealId === first.mealId));
  checkAgainstList(after, 'après retrait');
  const restored = P.viewPlan(ctx, P.restoreMealAt(ctx, P.removeMealAt(plan, first.dayIndex, first.mealIndex), first.dayIndex, 0));
  assert.equal(P.foodUsage(restored.days, 'noix').length, 8);
});

test('foodUsage : retirer tous les repas d\'un aliment le fait sortir de la liste et vide la modale', async () => {
  const w = await referenceWorld();
  const ctx = plannerCtx(w, FICTIVE);
  let plan = P.generateWeek(ctx, { seed: 14 });
  for (let rows = P.foodUsage(P.viewPlan(ctx, plan).days, 'noix'); rows.length; rows = P.foodUsage(P.viewPlan(ctx, plan).days, 'noix')) plan = P.removeMealAt(plan, rows[0].dayIndex, rows[0].mealIndex);
  const view = P.viewPlan(ctx, plan);
  assert.deepEqual(P.foodUsage(view.days, 'noix'), []);
  assert.ok(!entries(view).some((e) => e.id === 'noix'));
});

test('foodUsage : un jour de cheat meal n\'a aucune ligne pour le bloc, et la semaine reste cohérente', async () => {
  const w = await referenceWorld();
  const ctx = plannerCtx(w, FICTIVE);
  const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed: 14 }));
  assert.equal(view.shopping.cheat, true, 'précondition : la semaine contient un cheat meal');
  for (const e of entries(view)) assert.ok(P.foodUsage(view.days, e.id).every((r) => !r.meal.cheat));
});

test('foodUsage : repas introuvable, incomplet ou cheat ignorés ; aliment absent : liste vide', async () => {
  const w = await referenceWorld();
  const ctx = plannerCtx(w, null);
  const rice = w.foodIdx.get('riz-complet');
  const line = (id, qty, kind = 'food', food = w.foodIdx.get(id)) => ({ kind, id, food, qty, missing: false });
  const meal = (id, lines, extra = {}) => ({ ...w.meals[0], id, cheat: null, incomplete: false, lines, totals: { ...w.meals[0].totals, kcal: 400 }, ...extra });
  const days = [{ label: 'Lundi', factor: 1, items: [
    { slot: 'Dîner', id: 'a', meal: meal('a', [line('riz-complet', 100)]) },
    { slot: 'Dîner', id: 'b', meal: meal('b', [line('riz-complet', 100)], { incomplete: true }) },
    { slot: 'Dîner', id: 'c', meal: meal('c', [], { cheat: { kcal: 3000 } }) }, // un bloc cheat meal n'a aucune ligne d'aliment
    { slot: 'Dîner', id: 'd', meal: null },
  ] }];
  assert.deepEqual(P.foodUsage(days, 'riz-complet').map((r) => r.mealId), ['a']);
  const lined = [{ label: 'Lundi', factor: 1, items: [{ slot: 'Dîner', id: 'c', meal: meal('c', [line('riz-complet', 100)], { cheat: { kcal: 3000 } }) }] }];
  assert.deepEqual(P.foodUsage(lined, 'riz-complet'), [], 'un cheat meal n\'est jamais rendu, même avec des lignes');
  assert.deepEqual(P.foodUsage(days, 'absent'), []);
  assert.deepEqual(P.foodUsage([], 'riz-complet'), []);
  assert.equal(P.shoppingList(ctx, days).groups.flatMap((g) => g.items).find((e) => e.id === rice.id).uses, 1);
});

test('foodUsage : deux lignes du même aliment dans un repas = un seul repas, deux lignes détaillées, portion du jour appliquée, jamais fusionnées', async () => {
  const w = await referenceWorld();
  const ctx = plannerCtx(w, null);
  const line = (id, qty, kind = 'food', food = w.foodIdx.get(id)) => ({ kind, id, food, qty, missing: false });
  const m = { ...w.meals[0], id: 'm', cheat: null, incomplete: false, totals: { ...w.meals[0].totals, kcal: 500 }, lines: [line('kiwi', 100), line('riz-complet', 80), line('kiwi', 40)] };
  const days = [
    { label: 'Lundi', factor: 1, items: [{ slot: 'Dîner', id: 'm', meal: m }] },
    { label: 'Mardi', factor: 1.5, items: [{ slot: 'Déjeuner', id: 'm', meal: m }] },
  ];
  const rows = P.foodUsage(days, 'kiwi');
  assert.equal(rows.length, 2, 'une ligne par repas, même servi deux jours');
  assert.deepEqual(rows[0].lines, [{ lineIndex: 0, foodIndex: 0, qty: 100 }, { lineIndex: 2, foodIndex: 2, qty: 40 }]);
  near(assert, rows[0].qty, 140);
  near(assert, rows[1].qty, 210);
  near(assert, rows[1].kcal, 750);
  const entry = P.shoppingList(ctx, days).groups.flatMap((g) => g.items).find((e) => e.id === 'kiwi');
  assert.equal(entry.uses, 2);
  near(assert, entry.qty, 350);
});

test('foodUsage : quantités en cru (aliment cuit converti), état repris de la liste de courses', async () => {
  const w = await referenceWorld();
  const ctx = plannerCtx(w, null);
  const rice = w.foodIdx.get('riz-complet');
  const cooked = { ...rice, id: 'riz-cuit-test', name: 'Riz test (cuit)', state: 'cuit', weigh: 'cuit', convertible: true, per100: C.per100In(rice, 'cuit') };
  const m = { ...w.meals[0], id: 'm', cheat: null, incomplete: false, totals: { ...w.meals[0].totals, kcal: 500 }, lines: [{ kind: 'food', id: cooked.id, food: cooked, qty: 260, missing: false }] };
  const days = [{ label: 'Lundi', factor: 1.5, items: [{ slot: 'Dîner', id: 'm', meal: m }] }];
  const [row] = P.foodUsage(days, cooked.id);
  near(assert, row.qty, (260 * 1.5) / rice.coef, 1e-9);
  assert.equal(row.state, 'cru');
  assert.equal(P.shoppingList(ctx, days).groups[0].items[0].state, row.state);
});

test('foodUsage : un ingrédient interne se retrouve comme un aliment, sans rang d\'aliment', async () => {
  const w = await referenceWorld();
  const ctx = plannerCtx(w, FICTIVE);
  for (const seed of SEEDS) {
    const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed }));
    for (const e of entries(view).filter((x) => x.kind === 'internal')) {
      const rows = P.foodUsage(view.days, e.id);
      assert.equal(e.uses, rows.length);
      assert.ok(rows.every((r) => r.lines.every((l) => l.foodIndex === null)));
    }
  }
  // Les semaines tirées n'ont en général aucun ingrédient interne : cas construit à la main.
  const id = w.internal[0].id;
  const food = { id, name: w.internalIdx.get(id).name, unit: 'g', per100: C.normPer100(w.internalIdx.get(id).per100), convertible: false };
  const m = { ...w.meals[0], id: 'm', cheat: null, incomplete: false, totals: { ...w.meals[0].totals, kcal: 300 }, lines: [{ kind: 'food', id: 'kiwi', food: w.foodIdx.get('kiwi'), qty: 50, missing: false }, { kind: 'internal', id, food, qty: 100, missing: false }] };
  const days = [{ label: 'Lundi', factor: 1, items: [{ slot: 'Dîner', id: 'm', meal: m }] }];
  const rows = P.foodUsage(days, id);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].lines, [{ lineIndex: 1, foodIndex: null, qty: 100 }]);
  const list = P.shoppingList(ctx, days);
  assert.equal(list.recipeTotal, 1);
  assert.equal(list.groups.at(-1).items[0].kind, 'internal');
});
