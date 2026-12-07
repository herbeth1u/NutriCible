// tests/planner/batch-draw.test.mjs : tirage des paquets de parts (plafonds, nombre de jours, saison, jours longs, créneau optionnel, générateur propre).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { mealInSeason } from '../../src/season.js';
import { packDay, planBatches } from '../../src/planner/batch.js';
import { world } from '../helpers.mjs';
import { SLOT, SMALL, SALMON, KCAL, week, codes, dinnersOf, setup, partsIn, countOf } from './batch-helpers.mjs';

test('maxPerWeek: 0 : aucun plat en plusieurs fois ; weekChance: 0 : aucun paquet ; weekChance: 1 avec un candidat : un paquet chaque semaine', async () => {
  const none = await setup({ batch: { weekChance: 1, maxPerWeek: 0 }, extra: [['fic-3', 3]] });
  const never = await setup({ batch: { weekChance: 0, maxPerWeek: 3 }, extra: [['fic-3', 3]] });
  const always = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-3', 3]] });
  for (let seed = 1; seed <= 40; seed += 1) {
    const days = week(KCAL[seed % 4]);
    assert.deepEqual(partsIn(none.ctx, P.generateWeek(none.ctx, { seed, days })), {}, `maxPerWeek: 0, graine ${seed}`);
    assert.deepEqual(partsIn(never.ctx, P.generateWeek(never.ctx, { seed, days })), {}, `weekChance: 0, graine ${seed}`);
    assert.equal(countOf(P.generateWeek(always.ctx, { seed, days }), 'fic-3'), 3, `weekChance: 1, graine ${seed}`);
  }
});

test('planBatches : exactement batchParts jours ordinaires, distincts (un jour sans calories actives en est un) ; deux paquets de deux plats différents, sans jour commun', async () => {
  const { ctx } = await setup({ batch: { weekChance: 1, maxPerWeek: 2 }, extra: [['fic-2', 2], ['fic-3', 3]] });
  const days = [{ active: 400, cheat: false }, { active: 400, cheat: true }, { active: 0, cheat: false }, ...Array(4).fill({ active: 700, cheat: false })];
  const plan = P.generateWeek({ ...ctx, config: { ...ctx.config, planner: { ...ctx.config.planner, batch: { weekChance: 0, maxPerWeek: 0 } } } }, { seed: 4, days });
  for (let s = 1; s <= 30; s += 1) {
    const pinned = planBatches(ctx, plan, P.mulberry32(s));
    const byMeal = {};
    for (const [i, slots] of Object.entries(pinned)) {
      assert.ok(packDay(plan.days[i]), 'jour ordinaire');
      for (const [slot, id] of Object.entries(slots)) { assert.equal(slot, SLOT); (byMeal[id] ??= []).push(i); }
    }
    for (const [id, list] of Object.entries(byMeal)) assert.equal(list.length, ctx.mealIdx.get(id).batchParts);
    assert.equal(Object.values(pinned).length, Object.keys(pinned).length);
    assert.deepEqual(planBatches(ctx, plan, P.mulberry32(s)), pinned, 'même générateur : mêmes paquets');
  }
});

test('2 jours ordinaires (5 en cheat meal) avec batchParts: 3, ou 5 avec batchParts: 6 : pas de paquet, pas d\'erreur', async () => {
  const { ctx } = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-3', 3]] });
  const six = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-6', 6]] });
  const cheat = { active: 400, cheat: true };
  const on = { active: 400, cheat: false };
  for (let seed = 1; seed <= 10; seed += 1) {
    assert.deepEqual(partsIn(ctx, P.generateWeek(ctx, { seed, days: [on, on, cheat, cheat, cheat, cheat, cheat] })), {}, '2 jours ordinaires pour 3 parts');
    assert.deepEqual(partsIn(six.ctx, P.generateWeek(six.ctx, { seed, days: [on, on, on, on, on, cheat, cheat] })), {}, '5 jours ordinaires pour 6 parts');
  }
  assert.equal(countOf(P.generateWeek(six.ctx, { seed: 1, days: [on, on, on, on, on, on, cheat] }), 'fic-6'), 6, 'témoin : 6 jours ordinaires, un paquet');
  const rest = { active: 0, cheat: false };
  assert.equal(countOf(P.generateWeek(ctx, { seed: 2, days: [rest, rest, rest, cheat, cheat, cheat, cheat] }), 'fic-3'), 3, 'sans calories actives : jours ordinaires, donc éligibles (le Dîner existe)');
});

test('un plat au saumon en 3 parts avec maxSalmonMeals: 2 n\'est jamais tiré ; avec 3, il l\'est', async () => {
  const capped = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-s', 3, SALMON]], planner: (p) => ({ rules: { ...p.rules, maxSalmonMeals: 2 } }) });
  const open = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-s', 3, SALMON]], planner: (p) => ({ rules: { ...p.rules, maxSalmonMeals: 3 } }) });
  let drawn = 0;
  for (let seed = 1; seed <= 30; seed += 1) {
    const days = week(KCAL[seed % 2]);
    assert.equal(countOf(P.generateWeek(capped.ctx, { seed, days }), 'fic-s'), 0, `plafond 2, graine ${seed}`);
    const plan = P.generateWeek(open.ctx, { seed, days });
    const n = countOf(plan, 'fic-s');
    assert.ok(n === 0 || n === 3);
    if (n === 3) { drawn += 1; assert.ok(!codes(P.viewPlan(open.ctx, plan)).includes('salmon'), 'trois parts : au plafond, pas au-delà'); }
  }
  assert.ok(drawn > 0, 'témoin : avec un plafond de 3, le plat est tiré');
});

test('un plat hors saison au mois du planning n\'est jamais tiré ; un plat refusé un jour long n\'y est pas posé, et le paquet est refusé s\'il manque des jours', async () => {
  // Hors saison : un dîner absent en janvier, présent en juillet.
  const w0 = await world();
  const out = dinnersOf(w0).find((m) => !mealInSeason(m, 1) && mealInSeason(m, 7));
  assert.ok(out, 'un dîner de saison estivale existe dans le recueil');
  const { ctx } = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-saison', 3, out.id]] });
  for (let seed = 1; seed <= 10; seed += 1) {
    assert.equal(countOf(P.generateWeek({ ...ctx, month: 1 }, { seed, days: week(400) }), 'fic-saison'), 0, 'janvier : hors saison');
    assert.equal(countOf(P.generateWeek({ ...ctx, month: 7 }, { seed, days: week(400) }), 'fic-saison'), 3, 'juillet : de saison');
  }
  // Un jour long exige un dîner d'au moins bigMealMinKcal : un plat plus léger n'y est jamais posé.
  const light = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-leger', 3, SMALL], ['fic-leger6', 6, SMALL]] });
  const long = { active: 1500, cheat: false };
  const short = { active: 400, cheat: false };
  assert.ok(light.ctx.mealIdx.get('fic-leger').totals.kcal < light.ctx.config.planner.activity.bigMealMinKcal);
  const days = [long, long, short, short, short, short, short];
  for (let seed = 1; seed <= 20; seed += 1) {
    const plan = P.generateWeek({ ...light.ctx, meals: light.ctx.meals.filter((m) => m.id !== 'fic-leger6') }, { seed, days });
    const parts = partsIn(light.ctx, plan)['fic-leger'] ?? [];
    assert.ok(parts.length === 0 || parts.length === 3);
    assert.ok(parts.every((x) => x.day > 1), `graine ${seed} : jamais posé sur un jour long`);
  }
  // Six parts pour cinq jours qui l'admettent : refusé en entier (pas de paquet de 5).
  for (let seed = 1; seed <= 10; seed += 1) {
    const plan = P.generateWeek({ ...light.ctx, meals: light.ctx.meals.filter((m) => m.id !== 'fic-leger') }, { seed, days });
    assert.deepEqual(partsIn(light.ctx, plan), {}, 'cinq jours admis pour six parts');
  }
});

test('un plat en plusieurs fois d\'un créneau optionnel (Collation) est posé en entier, jamais omis', async () => {
  const w0 = await world();
  const snack = w0.meals.find((m) => m.category === 'Collation' && !m.cheat);
  const { ctx } = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-col', 2, snack.id]] });
  for (let seed = 1; seed <= 20; seed += 1) {
    const plan = P.generateWeek(ctx, { seed, days: week(KCAL[seed % 4]) });
    const list = partsIn(ctx, plan)['fic-col'] ?? [];
    assert.equal(list.length, 2, `graine ${seed}`);
    assert.ok(list.every((x) => x.slot === 'Collation'));
  }
});

test('planBatches ne consomme que son propre générateur : la graine du jour ne change pas', async () => {
  const { ctx } = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-2', 2]] });
  const plan = P.generateWeek(ctx, { seed: 9, days: week(400) });
  const alone = P.generateWeek({ ...ctx, meals: ctx.meals.filter((m) => m.id !== 'fic-2') }, { seed: 9, days: week(400) });
  assert.deepEqual(plan.days.map((d) => d.seed), alone.days.map((d) => d.seed));
  assert.deepEqual(plan.days.map((d) => d.label), alone.days.map((d) => d.label));
});
