import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../src/calc.js';
import * as P from '../../src/planner.js';
import { FICTIVE, FICTIVE_F, plannerCtx, tuneCtx, referenceWorld } from '../helpers.mjs';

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

test('règles : règles dures, variété, légumineuses et avertissements de règles identiques avec et sans retouche', async () => {
  const w = await referenceWorld();
  for (const [name, profile] of Object.entries(PROFILES)) {
    const on = tuneCtx(plannerCtx(w, profile), true);
    const off = tuneCtx(on, false);
    for (const seed of SEEDS.slice(0, 12)) {
      const plan = P.generateWeek(on, { seed });
      const a = P.viewPlan(on, plan);
      const b = P.viewPlan(off, stripTweaks(plan));
      const rules = (v) => v.warnings.filter((x) => !['kcal-gap', 'macro-week'].includes(x.code)).map((x) => `${x.day}|${x.code}|${x.level}`).sort();
      assert.deepEqual(rules(a), rules(b), `${name}, ${seed}`);
      assert.deepEqual(a.week.legumes, b.week.legumes);
      a.days.forEach((d, i) => assert.deepEqual(d.items.map((it) => [it.slot, it.id]), b.days[i].items.map((it) => [it.slot, it.id])));
    }
  }
});

test('garde-fou : sur 40 graines (femme fictive), aucun jour sous le minimum de protéines (critère du lot 3) et pas plus de jours à facteur ≤ 0,8 avec la retouche', async () => {
  const w = await referenceWorld();
  const on = tuneCtx(plannerCtx(w, FICTIVE_F), true);
  const off = tuneCtx(on, false);
  const share = (ctx) => {
    let days = 0; let prot = 0; let low = 0;
    for (let s = 0; s < 40; s += 1) {
      for (const d of P.viewPlan(ctx, P.generateWeek(ctx, { seed: s * 7919 + 1 })).days) {
        if (d.cheat) continue;
        days += 1;
        if (d.adjusted.protein >= d.target.protein.min - 1e-9) prot += 1; // minimum seul : le maximum n'est plus un critère
        if (d.factor <= 0.8 + 1e-9) low += 1;
      }
    }
    return { prot: (100 * prot) / days, low: (100 * low) / days };
  };
  const a = share(on);
  const b = share(off);
  assert.equal(a.prot, 100, `protéines sous le minimum : ${(100 - a.prot).toFixed(1)} % des jours`);
  assert.ok(a.prot >= b.prot, `protéines : ${a.prot.toFixed(1)} % contre ${b.prot.toFixed(1)} %`);
  assert.ok(a.low <= b.low, `facteur ≤ 0,8 : ${a.low.toFixed(1)} % contre ${b.low.toFixed(1)} %`); // les créneaux optionnels ramènent déjà ces jours à ~0 % sans retouche : pas de dégradation
});

test('sanitizePlan : retouches mal formées, doublons et 6ᵉ ligne écartés ; clé absente quand vide ; idempotence', async () => {
  const w = await referenceWorld();
  const ctx = tuneCtx(plannerCtx(w, FICTIVE), true);
  const plan = P.generateWeek(ctx, { seed: 3 });
  const base = stripTweaks(plan);
  assert.equal(JSON.stringify(P.sanitizePlan(JSON.parse(JSON.stringify(base)))), JSON.stringify(base), 'un planning sans tweaks ressort identique octet pour octet');
  const day = base.days[0];
  const [slot, id] = day.meals[0];
  const good = (n) => [slot, id, n, 'x', 10 + n];
  const raw = JSON.parse(JSON.stringify(base));
  raw.days[0].tweaks = [
    good(0), good(0), [slot, id, 1, 'x', 12.3456], [slot, id, -1, 'x', 5], [slot, id, 1.5, 'x', 5], [slot, id, 2, '', 5], ['', id, 3, 'x', 5], [slot, '', 3, 'x', 5],
    [slot, id, 4, 'x', 0], [slot, id, 4, 'x', -3], [slot, id, 4, 'x', 10001], [slot, id, 4, 'x', NaN], [slot, id, 4, 'x', '20'], [slot, id, 4, 'x'], [slot, id, 4, 'x', 5, 'trop'],
    ['Autre créneau', id, 5, 'x', 5], [slot, 'repas-absent', 5, 'x', 5], 'texte', null, 7,
    good(6), good(7), good(8), good(9), good(10), good(11),
  ];
  const clean = P.sanitizePlan(raw, { maxTweaks: 5 });
  assert.deepEqual(clean.days[0].tweaks, [good(0), [slot, id, 1, 'x', 12.35], good(6), good(7), good(8)], 'doublon, mal formées et 6ᵉ ligne écartés, grammes arrondis à 0,01');
  assert.deepEqual(P.sanitizePlan(JSON.parse(JSON.stringify(clean)), { maxTweaks: 5 }), clean, 'idempotence');
  assert.equal(P.sanitizePlan(raw, { maxTweaks: 2 }).days[0].tweaks.length, 2);
  assert.equal(P.sanitizePlan(raw).days[0].tweaks.length, 5, 'maxTweaks vaut 5 par défaut');
  const none = JSON.parse(JSON.stringify(base));
  none.days[0].tweaks = [['Autre créneau', id, 5, 'x', 5]];
  assert.ok(!('tweaks' in P.sanitizePlan(none).days[0]), 'clé absente quand il ne reste rien');
  none.days[0].tweaks = [];
  assert.ok(!('tweaks' in P.sanitizePlan(none).days[0]), 'jamais []');
  none.days[0].tweaks = 'x';
  assert.ok(!('tweaks' in P.sanitizePlan(none).days[0]));
  // une retouche ne survit pas à son repas ; un repas retiré garde les siennes
  const removed = JSON.parse(JSON.stringify(base));
  removed.days[0].removed = [[slot, id]];
  removed.days[0].meals = removed.days[0].meals.slice(1);
  removed.days[0].tweaks = [good(0)];
  assert.deepEqual(P.sanitizePlan(removed).days[0].tweaks, [good(0)]);
  removed.days[0].removed = [];
  assert.ok(!('tweaks' in P.sanitizePlan(removed).days[0]));
});

test('sanitizePlan : un planning généré avec retouches se relit à l\'identique (JSON), un planning sans retouche donne la même vue qu\'avant', async () => {
  const w = await referenceWorld();
  const on = tuneCtx(plannerCtx(w, FICTIVE_F), true);
  for (const seed of SEEDS.slice(0, 10)) {
    const plan = P.generateWeek(on, { seed });
    assert.deepEqual(P.sanitizePlan(JSON.parse(JSON.stringify(plan)), { adjust: on.config.planner.adjust, maxTweaks: 5 }), plan);
    const old = stripTweaks(plan);
    assert.deepEqual(P.viewPlan(tuneCtx(on, false), old), P.viewPlan(on, old), 'planning sans tweaks : même vue avec ou sans le réglage');
    for (const d of P.viewPlan(on, old).days) for (const it of d.items) assert.equal(it.meal, on.mealIdx.get(it.id));
  }
});

test('viewPlan : une retouche hors bornes, d\'un autre aliment, d\'un repas cheat ou d\'une ligne interne est ignorée sans erreur', async () => {
  const w = await referenceWorld();
  const ctx = tuneCtx(plannerCtx(w, FICTIVE_F), true);
  const { plan, i } = tweakedDay(ctx);
  const day = plan.days[i];
  const [slot, id, line, foodId, grams] = day.tweaks[0];
  const l = ctx.mealIdx.get(id).lines[line];
  const view = (tweaks) => P.viewPlan(ctx, { ...plan, days: plan.days.map((d, j) => (j === i ? { ...d, tweaks } : d)) });
  const bare = P.viewPlan(ctx, stripTweaks(plan));
  for (const bad of [[[slot, id, line, foodId, l.qty * 2.01]], [[slot, id, line, foodId, l.qty * 0.49]], [[slot, id, line, 'autre-aliment', grams]], [[slot, id, 99, foodId, grams]], [[slot, id, line, foodId, 'x']]]) {
    assert.deepEqual(view(bad).days[i], bare.days[i], JSON.stringify(bad));
  }
  const edge = view([[slot, id, line, foodId, l.qty * 2]]);
  assert.equal(edge.days[i].items.find((it) => it.id === id && it.slot === slot).tweaks[0].level, 'major');
  const v = view(day.tweaks);
  for (const it of v.days[i].items) if (it.tweaks) for (const t of it.tweaks) assert.ok(Math.abs(t.ratio - 1) > 1e-9);
});

test('viewPlan : le facteur de portion se calcule sur les repas retouchés ; aucun total, facteur ni niveau n\'est stocké', async () => {
  const w = await referenceWorld();
  const ctx = tuneCtx(plannerCtx(w, FICTIVE_F), true);
  const { plan, i } = tweakedDay(ctx);
  const d = P.viewPlan(ctx, plan).days[i];
  const recipeKcal = d.items.reduce((s, it) => s + ctx.mealIdx.get(it.id).totals.kcal, 0);
  assert.ok(Math.abs(d.totals.kcal - recipeKcal) > 1e-6, 'les totaux suivent les repas retouchés');
  assert.equal(d.base, C.fitFactor(d.basis.kcal, d.budget, ctx.config.planner.step));
  assert.deepEqual(Object.keys(plan.days[i]).sort(), ['active', 'adjust', 'cheat', 'label', 'meals', 'removed', 'seed', 'tweaks'], 'le jour ne stocke que des choix');
  for (const t of plan.days[i].tweaks) assert.deepEqual(t.map((v) => typeof v), ['string', 'string', 'number', 'string', 'number']);
});
