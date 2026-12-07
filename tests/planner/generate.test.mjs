import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { FICTIVE, FICTIVE_F, plannerCtx, rulesWarnings, world } from '../helpers.mjs';

const PROFILES = {
  homme: FICTIVE,
  femme: FICTIVE_F,
  léger: { ...FICTIVE_F, weightKg: 52, heightCm: 160 },
  lourd: { ...FICTIVE, weightKg: 95, heightCm: 190, age: 25 },
  'dépense saisie': { sex: '', age: null, heightCm: null, weightKg: 70, weightMinKg: null, weightMaxKg: null, restingKcal: 1650 },
  'sans profil': null,
};
const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 1);
/** Variété de la semaine : plafond par repas, jamais deux fois le même jour, plancher de repas distincts (hors jours de cheat meal). */
function assertVariety(plan, config, where) {
  const v = config.planner.variety;
  const count = new Map();
  for (const d of plan.days) {
    assert.equal(new Set(d.meals.map(([, id]) => id)).size, d.meals.length, `${where} : un repas deux fois le ${d.label}`);
    for (const [, id] of d.meals) count.set(id, (count.get(id) ?? 0) + 1);
  }
  for (const [id, n] of count) assert.ok(n <= v.maxPerMeal, `${where} : ${id} ${n} fois`);
  const regular = plan.days.filter((d) => !d.cheat).flatMap((d) => d.meals.map(([, id]) => id));
  assert.ok(new Set(regular).size / regular.length >= v.minDistinctShare - 1e-9, `${where} : ${new Set(regular).size} repas distincts sur ${regular.length}`);
}
/** Repas à légumineuses d'un planning lu par viewPlan : nombre total et nombre de jours distincts. */
const legumes = (view, config) => {
  const perDay = view.days.map((d) => d.items.filter((it) => it.meal && P.isLegume(it.meal, config)).length);
  return { meals: perDay.reduce((a, b) => a + b, 0), days: perDay.filter((n) => n > 0).length };
};

test('graine : la même graine redonne exactement la même semaine, des graines différentes la font varier', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const a = P.generateWeek(ctx, { seed: 2026 });
  assert.deepEqual(P.generateWeek(ctx, { seed: 2026 }), a);
  assert.equal(a.seed, 2026);
  assert.equal(a.v, P.PLAN_VERSION);
  const variants = new Set(SEEDS.slice(0, 12).map((s) => JSON.stringify(P.generateWeek(ctx, { seed: s }).days.map((d) => d.meals))));
  assert.ok(variants.size >= 10, `${variants.size} semaines différentes sur 12 graines`);
});

test('graine : mulberry32 est déterministe et mixSeed mélange', () => {
  const a = P.mulberry32(5);
  const b = P.mulberry32(5);
  const xs = Array.from({ length: 5 }, a);
  assert.deepEqual(xs, Array.from({ length: 5 }, b));
  assert.ok(xs.every((x) => x >= 0 && x < 1));
  assert.notDeepEqual(xs, Array.from({ length: 5 }, P.mulberry32(6)));
  assert.notEqual(P.mixSeed(1, 2), P.mixSeed(2, 1));
  assert.equal(P.mixSeed(1, 2), P.mixSeed(1, 2));
});

test('le tirage ne modifie ni le contexte ni le planning passé en paramètre', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const plan = P.generateWeek(ctx, { seed: 3 });
  const snap = JSON.stringify([plan, ctx.profile, ctx.week]);
  P.regenerateDay(ctx, plan, 1, { seed: 9 });
  P.setDayActive(ctx, plan, 0, 1500, { seed: 9 });
  P.setDayCheat(ctx, plan, 1, true, { seed: 9 });
  P.replacePlanMeal(plan, 0, plan.days[0].meals[0][1], 'autre');
  P.viewPlan(ctx, plan);
  assert.equal(JSON.stringify([plan, ctx.profile, ctx.week]), snap);
});

test('règles dures : tenues pour 60 graines et tous les profils fictifs, sans aucun avertissement alimentaire', async () => {
  const w = await world();
  for (const [name, profile] of Object.entries(PROFILES)) {
    const ctx = plannerCtx(w, profile);
    for (const seed of SEEDS) {
      const plan = P.generateWeek(ctx, { seed });
      const view = P.viewPlan(ctx, plan);
      const where = `${name}, graine ${seed}`;
      // seuls tolérés : le manque de macros de la semaine (« macro-week », toujours affiché) et les informations de bonus de la veille d'une grosse sortie : ce ne sont pas des règles alimentaires
      assert.deepEqual(rulesWarnings(view), [], where);
      assert.equal(plan.days.length, 7, where);
      // variété : plafond par repas, jamais deux fois le même jour, plancher de repas distincts hors cheat meal (voir aussi les tests « variété »)
      assertVariety(plan, w.config, where);
      // légumineuses : au moins minLegumeMeals repas, sur autant de jours distincts ; saumon au plus maxSalmonMeals fois, abats au plus une fois
      for (const d of view.days) assert.equal(d.cheat, plan.days[d.index].cheat, where);
      const lg = legumes(view, w.config);
      assert.ok(lg.meals >= w.config.planner.rules.minLegumeMeals, `${where} : ${lg.meals} repas à légumineuses`);
      assert.ok(lg.days >= w.config.planner.rules.minLegumeMeals, `${where} : légumineuses sur ${lg.days} jours seulement`);
      assert.deepEqual(view.week.legumes, { count: lg.meals, min: w.config.planner.rules.minLegumeMeals }, where);
      const all = view.days.flatMap((d) => d.items.map((it) => it.meal));
      assert.ok(all.filter((m) => P.isSalmon(m, w.config)).length <= w.config.planner.rules.maxSalmonMeals, `${where} : saumon`);
      assert.ok(all.filter((m) => P.isOffal(m, w.config)).length <= 1, `${where} : abats`);
      // lait + cacao seulement dès milkCocoa.fromActive kcal actives
      for (const d of view.days) for (const it of d.items) {
        if (P.hasMilkCocoa(it.meal, w.config)) assert.ok(d.active >= w.config.planner.rules.milkCocoa.fromActive, `${where} : lait + cacao le ${d.label} (${d.active} kcal actives)`);
      }
    }
  }
});
