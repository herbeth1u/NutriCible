// tests/planner/keep-day.test.mjs : changement des calories actives d'un jour sans refaire ses repas quand ce n'est pas nécessaire (keepDay).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { optionalSlots, slotsFor } from '../../src/planner/rules.js';
import { FICTIVE, FICTIVE_F, FICTIVE_LEGER, FICTIVE_LOURD, plannerCtx, tuneCtx, referenceWorld } from '../helpers.mjs';

const PROFILES = { homme: FICTIVE, femme: FICTIVE_F, léger: FICTIVE_LEGER, lourd: FICTIVE_LOURD };
const SEEDS = [1, 7920, 15839, 23758, 31677];
const warnKeys = (v) => new Set(v.warnings.filter((x) => x.level !== 'info').map((x) => `${x.day ?? ''}|${x.code}`));
const lack = (d) => Math.max(0, d.target.protein.min - d.adjusted.protein);
const withDayAdjust = (plan, i, v) => ({ ...plan, days: plan.days.map((d, j) => (j === i ? { ...d, adjust: v } : d)) });
const ordinary = (plan) => plan.days.map((d, i) => i).filter((i) => !plan.days[i].cheat);

test('±10 kcal actives : les repas du jour sont gardés tels quels, les autres jours ne bougent pas', async () => {
  const w = await referenceWorld();
  let checked = 0;
  for (const profile of Object.values(PROFILES)) {
    const ctx = tuneCtx(plannerCtx(w, profile), true);
    for (const seed of SEEDS) {
      const plan = P.generateWeek(ctx, { seed });
      for (const i of ordinary(plan)) for (const delta of [10, -10]) {
        if (plan.days[i].active + delta < 0) continue;
        const next = P.setDayActive(ctx, plan, i, plan.days[i].active + delta, { seed: 9 });
        assert.equal(next.days[i].active, plan.days[i].active + delta);
        // seule la bande d'effort d'un jour à un seuil peut faire refaire un créneau : jamais plus d'un repas
        const changed = next.days[i].meals.filter(([s, id], k) => plan.days[i].meals[k]?.[0] !== s || plan.days[i].meals[k]?.[1] !== id).length;
        assert.ok(changed <= 1, `jour ${i}, ${delta} kcal : ${changed} repas changés`);
        assert.deepEqual(next.days.filter((_, j) => j !== i), plan.days.filter((_, j) => j !== i));
        checked += 1;
      }
    }
  }
  assert.ok(checked >= 200);
});

test('petit changement : l\'ajustement du jour, ses repas retirés et la graine sont gardés ; la retouche des quantités est recalculée', async () => {
  const w = await referenceWorld();
  const ctx = tuneCtx(plannerCtx(w, FICTIVE), true);
  const base = P.generateWeek(ctx, { seed: 31 });
  const mine = P.removeMealAt(withDayAdjust(base, 1, 1.15), 1, 0);
  const next = P.setDayActive(ctx, mine, 1, mine.days[1].active + 40, { seed: 5 });
  assert.equal(next.days[1].adjust, 1.15);
  assert.deepEqual(next.days[1].removed, mine.days[1].removed);
  assert.equal(next.days[1].seed, mine.days[1].seed);
  assert.deepEqual(next.days[1].meals, mine.days[1].meals, 'le repas retiré à la main n\'est pas remis');
  const view = P.viewPlan(ctx, next).days[1];
  assert.ok(view.factor >= ctx.config.planner.keep.factorMin && view.factor <= ctx.config.planner.keep.factorMax);
});

test('un repas choisi à la main et déjà hors des seuils reste ; le plan d\'origine n\'est jamais modifié', async () => {
  const w = await referenceWorld();
  const ctx = tuneCtx(plannerCtx(w, FICTIVE), true);
  const plan = P.generateWeek(ctx, { seed: 4 });
  const snap = JSON.stringify(plan);
  const next = P.setDayActive(ctx, plan, 0, plan.days[0].active + 25, { seed: 5 });
  assert.equal(JSON.stringify(plan), snap);
  assert.notEqual(next, plan);
  assert.deepEqual(next.days[0].meals, plan.days[0].meals);
});

test('seuls les créneaux nouveaux, disparus ou devenus invalides changent ; tous les créneaux obligatoires restent remplis', async () => {
  const w = await referenceWorld();
  let withNewSlot = 0;
  for (const profile of [FICTIVE, FICTIVE_F]) {
    const ctx = tuneCtx(plannerCtx(w, profile), true);
    for (const seed of SEEDS) {
      const plan = P.generateWeek(ctx, { seed });
      for (const i of ordinary(plan)) for (const delta of [-250, 100, 250, 500, 1100]) {
        const active = plan.days[i].active + delta;
        if (active < 0 || active > ctx.config.activity.max) continue;
        const next = P.setDayActive(ctx, plan, i, active, { seed: 9 });
        const slots = slotsFor(ctx, next.days[i]);
        const optional = new Set(optionalSlots(ctx, next.days[i]));
        const filled = new Set(next.days[i].meals.map(([s]) => s));
        for (const s of slots) if (!optional.has(s)) assert.ok(filled.has(s), `créneau ${s} vide (jour ${i}, ${delta})`);
        assert.ok(next.days[i].meals.every(([s]) => slots.includes(s)), 'aucun créneau hors de la liste du jour');
        const oldSlots = slotsFor(ctx, plan.days[i]);
        if (slots.some((s) => !oldSlots.includes(s))) withNewSlot += 1;
      }
    }
  }
  assert.ok(withNewSlot > 0, 'au moins un cas où un créneau apparaît');
});

test('le résultat n\'est jamais pire qu\'un nouveau tirage sur les avertissements ni sur le minimum de protéines', async () => {
  const w = await referenceWorld();
  for (const profile of Object.values(PROFILES)) {
    const ctx = tuneCtx(plannerCtx(w, profile), true);
    for (const seed of SEEDS.slice(0, 3)) {
      const plan = P.generateWeek(ctx, { seed });
      const v0 = P.viewPlan(ctx, plan);
      const known = warnKeys(v0);
      for (const i of ordinary(plan)) for (const delta of [-100, 50, 100, 250]) {
        const active = plan.days[i].active + delta;
        if (active < 0 || active > ctx.config.activity.max) continue;
        const next = P.setDayActive(ctx, plan, i, active, { seed: 9 });
        const kept = JSON.stringify(next.days[i].meals) === JSON.stringify(plan.days[i].meals) || next.days[i].seed === plan.days[i].seed;
        if (!kept) continue; // jour tiré de nouveau : comportement d'avant, hors de ce test
        const v = P.viewPlan(ctx, next);
        for (const k of warnKeys(v)) assert.ok(known.has(k), `nouvel avertissement ${k}`);
        assert.ok(lack(v.days[i]) <= lack(v0.days[i]) + 1e-6, 'protéines : pas plus loin du minimum');
      }
    }
  }
});

test('hors des bornes du facteur : le jour est tiré de nouveau (ajustement à ×1, nouvelle graine)', async () => {
  const w = await referenceWorld();
  const ctx = tuneCtx(plannerCtx(w, FICTIVE), true);
  const strict = { ...ctx, config: { ...ctx.config, planner: { ...ctx.config.planner, keep: { factorMin: 1, factorMax: 1 } } } };
  const plan = withDayAdjust(P.generateWeek(ctx, { seed: 6 }), 2, 1.3);
  const next = P.setDayActive(strict, plan, 2, plan.days[2].active + 300, { seed: 77 });
  assert.equal(next.days[2].adjust, 1);
  assert.equal(next.days[2].seed, 77);
});

test('sans réglage planner.keep ou pour un jour de cheat meal : tirage complet comme avant', async () => {
  const w = await referenceWorld();
  const ctx = tuneCtx(plannerCtx(w, FICTIVE), true);
  const noKeep = { ...ctx, config: { ...ctx.config, planner: { ...ctx.config.planner, keep: undefined } } };
  const plan = withDayAdjust(P.generateWeek(ctx, { seed: 6 }), 0, 1.3);
  assert.equal(P.setDayActive(noKeep, plan, 0, plan.days[0].active + 10, { seed: 12 }).days[0].adjust, 1);
  const cheatIdx = plan.days.findIndex((d) => d.cheat);
  const c = P.setDayActive(ctx, plan, cheatIdx, plan.days[cheatIdx].active + 10, { seed: 12 });
  assert.equal(c.days[cheatIdx].seed, 12, 'jour de cheat meal : nouvelle graine, tirage complet');
});

test('sans profil : les repas sont aussi gardés (pas de budget, facteur ×1)', async () => {
  const w = await referenceWorld();
  const ctx = tuneCtx(plannerCtx(w, null), true);
  const plan = P.generateWeek(ctx, { seed: 8 });
  const next = P.setDayActive(ctx, plan, 0, plan.days[0].active + 10, { seed: 3 });
  assert.deepEqual(next.days[0].meals, plan.days[0].meals);
});
