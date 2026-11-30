import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { tweakLevel, tweakLimits } from '../../src/tweaks.js';
import { FICTIVE, FICTIVE_F, plannerCtx, tuneCtx, world } from '../helpers.mjs';

const PROFILES = {
  homme: FICTIVE,
  femme: FICTIVE_F,
  léger: { ...FICTIVE_F, weightKg: 52, heightCm: 160 },
  lourd: { ...FICTIVE, weightKg: 95, heightCm: 190, age: 25 },
};
const SEEDS = Array.from({ length: 30 }, (_, i) => i * 7919 + 1);
const stripTweaks = (plan) => ({ ...plan, days: plan.days.map(({ tweaks, ...d }) => d) });
/** Un jour retouché de la semaine, avec le planning, ou null. */
function tweakedDay(ctx, seeds = SEEDS) {
  for (const seed of seeds) {
    const plan = P.generateWeek(ctx, { seed });
    const i = plan.days.findIndex((d) => d.tweaks?.length);
    if (i >= 0) return { plan, i, seed };
  }
  return null;
}

test('tirage intact : mêmes repas et mêmes repas retirés avec et sans retouche (30 graines × 4 profils)', async () => {
  const w = await world();
  for (const [name, profile] of Object.entries(PROFILES)) {
    const on = tuneCtx(plannerCtx(w, profile), true);
    const off = tuneCtx(on, false);
    for (const seed of SEEDS) {
      const a = P.generateWeek(on, { seed });
      const b = P.generateWeek(off, { seed });
      assert.deepEqual(a.days.map((d) => [d.meals, d.removed, d.seed, d.adjust, d.dayType]), b.days.map((d) => [d.meals, d.removed, d.seed, d.adjust, d.dayType]), `${name}, graine ${seed}`);
      assert.deepEqual(stripTweaks(a), b, `${name}, graine ${seed} : seule la clé tweaks diffère`);
    }
  }
});

test('interrupteur : enabled faux ou bloc absent = planning d\'avant, aucune clé tweaks, vue sans retouche', async () => {
  const w = await world();
  const on = tuneCtx(plannerCtx(w, FICTIVE_F), true);
  for (const enabled of [false, null]) {
    const ctx = tuneCtx(on, enabled);
    for (const seed of SEEDS.slice(0, 6)) {
      const plan = P.generateWeek(ctx, { seed });
      assert.ok(plan.days.every((d) => !('tweaks' in d)), `enabled=${enabled}`);
      assert.equal(JSON.stringify(plan), JSON.stringify(stripTweaks(P.generateWeek(on, { seed }))));
      const view = P.viewPlan(ctx, plan);
      assert.ok(view.days.every((d) => d.items.every((it) => !it.tweaks && it.meal === ctx.mealIdx.get(it.id))));
    }
  }
  assert.equal(P.tuneOpts(tuneCtx(on, false).config), null);
  assert.equal(P.tuneOpts(tuneCtx(on, null).config), null);
  assert.ok(P.tuneOpts(on.config));
});

test('interrupteur : un planning déjà retouché reste lu retouché quand enabled passe à faux (le calcul s\'arrête, rien n\'est réécrit)', async () => {
  const w = await world();
  const on = tuneCtx(plannerCtx(w, FICTIVE_F), true);
  const { plan, i } = tweakedDay(on);
  const off = tuneCtx(on, false);
  assert.deepEqual(P.viewPlan(off, plan), P.viewPlan(on, plan));
  assert.ok(P.viewPlan(off, plan).days[i].items.some((it) => it.tweaks));
  // enabled faux : régénérer un jour efface ses retouches et n'en recalcule pas
  const next = P.regenerateDay(off, plan, i, { seed: 5 });
  assert.ok(!('tweaks' in next.days[i]));
});

test('bornes : au plus 5 lignes par jour, rapports dans bounds et dans la plage de leur type, jamais de retouche interdite', async () => {
  const w = await world();
  let seen = 0;
  for (const [name, profile] of Object.entries(PROFILES)) {
    const ctx = tuneCtx(plannerCtx(w, profile), true);
    const t = tweakLimits(ctx.config);
    for (const seed of SEEDS) {
      const plan = P.generateWeek(ctx, { seed });
      for (const d of plan.days) {
        const tweaks = d.tweaks ?? [];
        assert.ok(tweaks.length <= t.maxTweaks, `${name}, ${seed}, ${d.label} : ${tweaks.length} lignes`);
        const keys = tweaks.map(([s, id, l]) => `${s}|${id}|${l}`);
        assert.equal(new Set(keys).size, keys.length, 'une ligne une seule fois');
        for (const [slot, id, line, foodId, grams] of tweaks) {
          const meal = ctx.mealIdx.get(id);
          const l = meal.lines[line];
          assert.ok(d.meals.some(([s, m]) => s === slot && m === id), 'repas du jour');
          assert.equal(l.kind, 'food');
          assert.equal(l.id, foodId);
          const r = grams / l.qty;
          const typeRule = t.types[l.food.type];
          assert.ok(typeRule, `type ${l.food.type} retouchable`);
          const rule = meal.category === 'Récupération' ? ctx.config.planner.activity.recovery.tweak : typeRule; // le repas de récupération a ses propres bornes
          assert.ok(r >= rule.min - 1e-9 && r <= rule.max + 1e-9, `r ${r} dans la plage ${meal.category === 'Récupération' ? 'du repas de récupération' : 'du type'}`);
          assert.ok(r >= rule.min && rule.min >= t.bounds.min && rule.max <= t.bounds.max);
          assert.notEqual(tweakLevel(r, t), 'forbidden');
          assert.ok(Math.abs(r - 1) > 1e-9, 'jamais une ligne à sa quantité de base');
          assert.equal(grams, Math.round(grams * 100) / 100);
          assert.ok(!t.excludeCategories.includes(meal.category), `catégorie ${meal.category}`);
          assert.ok(!meal.cheat);
          seen += 1;
        }
      }
    }
  }
  assert.ok(seen > 500, `${seen} retouches vérifiées`);
});

test('bornes : aucune retouche sur un jour fixe, sans profil, ni sur une catégorie exclue ; aucune ligne interne', async () => {
  const w = await world();
  const noProfile = tuneCtx(plannerCtx(w, null), true);
  for (const seed of SEEDS.slice(0, 10)) {
    const plan = P.generateWeek(noProfile, { seed });
    assert.ok(plan.days.every((d) => !('tweaks' in d)), 'sans profil : aucune retouche');
    assert.deepEqual(P.viewPlan(noProfile, plan), P.viewPlan(tuneCtx(noProfile, false), plan));
  }
  const ctx = tuneCtx(plannerCtx(w, FICTIVE), true);
  for (const seed of SEEDS.slice(0, 10)) {
    const plan = P.generateWeek(ctx, { seed });
    plan.days.forEach((d) => { if (P.isFixedType(ctx.config, d.dayType)) assert.ok(!('tweaks' in d), 'jour fixe'); });
  }
  // tuneDay lui-même : repas exclus, cheat, incomplet, ligne interne
  const dt = ctx.config.dayTypes.find((x) => x.id === 'repos');
  const budget = 2200;
  const excluded = w.meals.filter((m) => ctx.config.planner.tune.excludeCategories.includes(m.category) && !m.cheat && !m.incomplete).slice(0, 4);
  assert.ok(excluded.length);
  assert.deepEqual(P.tuneDay(ctx, dt, excluded.map((meal) => ({ slot: meal.category, meal })), budget), []);
  const cheat = w.meals.find((m) => m.cheat);
  assert.deepEqual(P.tuneDay(ctx, dt, [{ slot: 'Repas plaisir', meal: cheat }, { slot: 'x', meal: null }], budget), []);
  const withInternal = w.meals.filter((m) => !m.cheat && m.lines.some((l) => l.kind === 'internal') && !ctx.config.planner.tune.excludeCategories.includes(m.category)).slice(0, 6);
  const out = P.tuneDay(ctx, dt, withInternal.map((meal) => ({ slot: meal.category, meal })), 3000);
  for (const [, id, line] of out) assert.equal(ctx.mealIdx.get(id).lines[line].kind, 'food');
  // sorties immédiates : pas de budget, jour fixe, désactivée
  const some = w.meals.filter((m) => !m.cheat && !m.incomplete && !ctx.config.planner.tune.excludeCategories.includes(m.category)).slice(0, 4).map((meal) => ({ slot: meal.category, meal }));
  assert.ok(P.tuneDay(ctx, dt, some, 1800).length > 0, 'cas témoin : un jour sous-dimensionné est retouché');
  assert.deepEqual(P.tuneDay(ctx, dt, some, null), []);
  assert.deepEqual(P.tuneDay(ctx, ctx.config.dayTypes.find((x) => x.id === 'cheat'), some, 1800), []);
  assert.deepEqual(P.tuneDay(tuneCtx(ctx, false), dt, some, 1800), []);
});

test('déterminisme : deux générations donnent les mêmes retouches ; tuneDay est pure (aucune modification des repas)', async () => {
  const w = await world();
  const ctx = tuneCtx(plannerCtx(w, FICTIVE_F), true);
  for (const seed of SEEDS.slice(0, 8)) assert.deepEqual(P.generateWeek(ctx, { seed }), P.generateWeek(ctx, { seed }));
  const dt = ctx.config.dayTypes.find((x) => x.id === 'repos');
  const meals = w.meals.filter((m) => !m.cheat && !m.incomplete && !ctx.config.planner.tune.excludeCategories.includes(m.category)).slice(0, 4);
  const items = meals.map((meal) => ({ slot: meal.category, meal }));
  const before = JSON.stringify(items);
  const a = P.tuneDay(ctx, dt, items, 1900);
  assert.equal(JSON.stringify(items), before);
  assert.deepEqual(P.tuneDay(ctx, dt, items, 1900), a);
});
