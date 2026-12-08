// tests/data/quiches-draw.test.mjs : quiches au tirage (saison de décembre, recueil réel sur 60 graines et quatre profils fictifs), retouches, liste de courses.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { shoppingList } from '../../src/planner/shopping.js';
import { FICTIVE, FICTIVE_F, FICTIVE_LEGER, FICTIVE_LOURD, plannerCtx } from '../helpers.mjs';
import { LEGUMES, isQuiche, qty, setup, week, partsIn } from './quiches-helpers.mjs';

test('décembre : aucune quiche au brocoli n\'est tirée, les autres peuvent l\'être (brocoli de juin à novembre)', async () => {
  const { ctx } = await setup({ weekChance: 1, month: 12 });
  const seen = new Set();
  for (let seed = 1; seed <= 40; seed += 1) for (const active of [400, 700]) for (const id of Object.keys(partsIn(P.generateWeek(ctx, { seed, days: week(active) })))) seen.add(id);
  assert.ok(![...seen].some((id) => id.includes('brocoli')), 'aucun brocoli en décembre');
  assert.ok(seen.size >= 4, `plusieurs autres quiches tirées : ${[...seen].join(', ')}`);
  const juillet = await setup({ weekChance: 1, month: 7 });
  const ete = new Set();
  for (let seed = 1; seed <= 40; seed += 1) for (const id of Object.keys(partsIn(P.generateWeek(juillet.ctx, { seed, days: week(400) })))) ete.add(id);
  assert.ok([...ete].some((id) => id.includes('brocoli')), 'brocoli en juillet');
});

test('recueil réel avec les quiches : aucun avertissement alimentaire, plafond par repas hors parts (60 graines, quatre profils fictifs)', async () => {
  const { w } = await setup();
  const forbidden = ['legume', 'salmon', 'offal', 'category', 'variety', 'empty-slot', 'missing-meal', 'incomplete'];
  const { maxPerMeal } = w.config.planner.variety;
  let withQuiche = 0;
  for (const [name, profile] of Object.entries({ homme: FICTIVE, femme: FICTIVE_F, leger: FICTIVE_LEGER, lourd: FICTIVE_LOURD })) {
    const ctx = plannerCtx(w, profile);
    for (let i = 0; i < 60; i += 1) {
      const plan = P.generateWeek(ctx, { seed: i * 7919 + 1 });
      const view = P.viewPlan(ctx, plan);
      assert.deepEqual(view.warnings.filter((x) => forbidden.includes(x.code) || x.code === 'batch').map((x) => x.code), [], `${name}, graine ${i}`);
      const count = new Map();
      for (const d of plan.days) for (const [, id] of d.meals) if (!isQuiche(id)) count.set(id, (count.get(id) ?? 0) + 1);
      assert.ok([...count.values()].every((n) => n <= maxPerMeal), `${name}, graine ${i} : plafond par repas hors parts`);
      if (Object.keys(partsIn(plan)).length) withQuiche += 1;
    }
  }
  assert.ok(withQuiche > 0, 'des semaines avec un paquet de quiche sont contrôlées');
});

test('jour avec une part de quiche retouché : lignes dans les bornes de leur type, farine à sa quantité fixe, kcal du jour dans la cible', async () => {
  const { w, ctx } = await setup({ weekChance: 1 });
  const types = w.config.planner.tune.types;
  const gap = w.config.planner.gapWarning;
  let checked = 0;
  let tweaked = 0;
  for (let seed = 1; seed <= 40; seed += 1) {
    const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed, days: week(700) }));
    for (const d of view.days) for (const it of d.items.filter((x) => isQuiche(x.id))) {
      const def = w.mealIdx.get(it.id);
      assert.equal(qty(it.meal, 'i-farine-t150'), 66.7, `${it.id} : farine`);
      for (const t of it.tweaks ?? []) {
        const b = types[def.lines[t.line].food.type];
        assert.ok(t.qty >= t.base * b.min - 1e-6 && t.qty <= t.base * b.max + 1e-6, `${it.id} : ${t.foodId} ${t.qty} (base ${t.base})`);
        tweaked += 1;
      }
      assert.ok(Math.abs(d.delta) <= gap * d.budget, `graine ${seed} : écart ${d.delta} kcal pour ${d.budget}`);
      checked += 1;
    }
  }
  assert.ok(checked >= 30 && tweaked > 0, `${checked} jours de quiche contrôlés, ${tweaked} retouches`);
});

test('liste de courses de la semaine avec les 3 parts : totaux à ±10 % de la recette entière (portions de 1, sans retouche)', async () => {
  const { ctx } = await setup({ weekChance: 1, tune: false, month: 12 });
  const ref = { 'filet-poulet': 300, 'i-farine-t150': 200, oeufs: 165, 'lait-demi-ecreme': 150, 'fromage-blanc-0': 100, 'huile-olive': 20 };
  let checked = 0;
  for (let seed = 1; seed <= 20 && checked < 5; seed += 1) {
    const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed, days: week(700) }));
    const days = view.days.map((d) => ({ ...d, factor: 1, items: d.items.filter((i) => isQuiche(i.id)).map((i) => ({ ...i, factor: 1 })) })).filter((d) => d.items.length);
    if (!days.length) continue;
    assert.equal(days.length, 3);
    const entries = new Map(shoppingList(ctx, days).groups.flatMap((g) => g.items).map((e) => [e.id, e]));
    for (const [id, grams] of Object.entries(ref)) assert.ok(Math.abs(entries.get(id).qty - grams) / grams <= 0.1, `${id} : ${entries.get(id).qty} pour ${grams}`);
    const legume = [...entries.values()].find((e) => LEGUMES.includes(e.id));
    assert.ok(Math.abs(legume.qty - 350) / 350 <= 0.1, `${legume.id} cru : ${legume.qty} pour 350`);
    checked += 1;
  }
  assert.equal(checked, 5);
});
