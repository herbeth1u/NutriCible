import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { clampFactor, FACTOR_MAX } from '../../src/day.js';
import { FICTIVE, near, plannerCtx, world } from '../helpers.mjs';

const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 1);
const codes = (view) => view.warnings.map((x) => x.code);
const r2 = (n) => Math.round(n * 100) / 100;
/** Le même planning avec un ajustement de semaine et des ajustements de jours (`days` : { indice: valeur }). */
const withAdjust = (plan, week, days = {}) => ({ ...plan, adjust: week, days: plan.days.map((d, i) => ({ ...d, adjust: days[i] ?? d.adjust })) });
const allDays = (plan, v) => Object.fromEntries(plan.days.map((_, i) => [i, v]));

test('curseurs : factor = r2(base × semaine × jour) borné à [0,5 ; 2], jour sans repas ajusté inchangé, d.factor invariant par clampFactor, écart toujours par rapport au budget', async () => {
  const w = await world();
  const ctx = plannerCtx(w, FICTIVE);
  for (const seed of SEEDS.slice(0, 10)) {
    const plan = P.generateWeek(ctx, { seed });
    const ref = P.viewPlan(ctx, plan);
    for (const [wk, dk] of [[0.9, 1.1], [1.25, 2], [1, 3], [0.75, 0.5], [1, 1.37], [1.1, 1]]) {
      const view = P.viewPlan(ctx, withAdjust(plan, wk, allDays(plan, dk)));
      const where = `graine ${seed}, semaine ×${wk}, jour ×${dk}`;
      assert.equal(view.week.adjust, wk);
      for (const d of view.days) {
        const r = ref.days[d.index];
        assert.equal(clampFactor(d.factor), d.factor, `${where} : ${d.label} invariant par clampFactor`);
        assert.ok(d.factor >= 0.5 && d.factor <= FACTOR_MAX, where);
        near(assert, d.base, r.base, 1e-12);
        near(assert, d.mult, wk * dk, 1e-12);
        near(assert, d.factor, Math.min(FACTOR_MAX, Math.max(0.5, r2(d.base * wk * dk))), 1e-12);
        assert.ok(!('goal' in d), 'plus de cible ajustée');
        near(assert, d.delta, d.adjusted.kcal - d.budget, 1e-9);
        // le bloc d'un jour de cheat meal suit l'ajustement seul (jamais le facteur de départ) ; les autres repas, le facteur du jour
        for (const it of d.items) near(assert, it.factor, it.meal.cheat ? clampFactor(d.mult) : d.factor, 1e-12);
        near(assert, d.adjusted.kcal, d.items.reduce((n, it) => n + it.meal.totals.kcal * it.factor, 0), 1e-6);
      }
    }
  }
});

test('curseurs : sans profil, le facteur ne vient que des ajustements ; sans budget ni écart', async () => {
  const w = await world();
  const ctx = plannerCtx(w, null);
  const plan = P.generateWeek(ctx, { seed: 3 });
  const view = P.viewPlan(ctx, withAdjust(plan, 0.9, allDays(plan, 1.1)));
  for (const d of view.days) {
    assert.equal(d.base, 1);
    assert.equal(d.delta, null);
    assert.equal(d.factor, r2(0.9 * 1.1));
  }
  assert.equal(P.realignedDayAdjust(ctx, withAdjust(plan, 0.9, { 0: 1.3 }), 0), 1.3, 'sans budget : l\'ajustement actuel est rendu');
});

test('curseur de la semaine : le solde de la semaine est proportionnel au curseur, bloc du jour de cheat meal compris', async () => {
  const w = await world();
  const ctx = plannerCtx(w, FICTIVE);
  let checked = 0;
  for (const seed of SEEDS.slice(0, 12)) {
    const plan = P.generateWeek(ctx, { seed });
    const ref = P.viewPlan(ctx, plan);
    const openKcal = ref.days.reduce((s, d) => s + d.adjusted.kcal, 0);
    for (const wk of [0.8, 0.9, 1.1, 1.2]) {
      const view = P.viewPlan(ctx, withAdjust(plan, wk));
      if (view.days.some((d) => d.factor === 0.5 || d.factor === FACTOR_MAX)) continue; // facteur borné : plus proportionnel
      const tol = 0.005 * ref.days.reduce((s, d) => s + d.totals.kcal, 0) + 1; // facteur arrondi au centième
      near(assert, view.week.total.kcal, wk * openKcal, tol);
      near(assert, view.week.balance, ref.week.balance + (wk - 1) * openKcal, tol);
      checked += 1;
    }
  }
  assert.ok(checked > 20, `${checked} cas vérifiés`);
});

test('curseurs : kcal-gap se compare au budget et n\'est pas émis quand l\'écart est voulu (curseur ≠ ×1)', async () => {
  const w = await world();
  const ctx = plannerCtx(w, FICTIVE);
  let checked = 0;
  for (const seed of SEEDS.slice(0, 12)) {
    const plan = P.generateWeek(ctx, { seed });
    const view = P.viewPlan(ctx, withAdjust(plan, 1.2));
    if (view.days.some((d) => d.factor === 0.5 || d.factor === FACTOR_MAX)) continue;
    for (const d of view.days) {
      assert.ok(Math.abs(d.delta) > w.config.planner.gapWarning * d.budget, `${d.label} : l'écart au budget dépasse le seuil`);
    }
    assert.ok(!codes(view).includes('kcal-gap'), `graine ${seed}`);
    checked += 1;
  }
  assert.ok(checked > 5);
});

test('curseurs : un ajustement hors d\'atteinte (facteur borné) reste signalé comme budget hors de portée', async () => {
  const w = await world();
  const ctx = plannerCtx(w, FICTIVE);
  const plan = P.generateWeek(ctx, { seed: 2 });
  const view = P.viewPlan(ctx, withAdjust(plan, 1.25, allDays(plan, 3)));
  for (const d of view.days) assert.ok(d.factor <= FACTOR_MAX);
  assert.ok(view.days.some((d) => d.factor === FACTOR_MAX));
  assert.ok(codes(view).includes('kcal-gap'));
});

test('« Réaligner sur la cible » : après un retrait, l\'ajustement du jour ramène les apports sur la cible de maintien, quel que soit le curseur de la semaine', async () => {
  const w = await world();
  const ctx = plannerCtx(w, FICTIVE);
  let checked = 0;
  for (const seed of SEEDS.slice(0, 10)) {
    for (const wk of [1, 0.9]) {
      const plan = withAdjust(P.generateWeek(ctx, { seed }), wk);
      for (const i of [0, 1, 3, 4, 5]) {
        const day = plan.days[i];
        const k = day.meals.map(([, id]) => ctx.mealIdx.get(id).totals.kcal).reduce((m, v, j, a) => (v < a[m] ? j : m), 0); // le repas le plus léger
        const removed = P.removeMealAt(plan, i, k);
        const adj = P.realignedDayAdjust(ctx, removed, i);
        assert.ok(adj >= w.config.planner.adjust.day.min && adj <= w.config.planner.adjust.day.max);
        const d = P.viewPlan(ctx, withAdjust(removed, wk, { [i]: adj })).days[i];
        if (d.factor === 0.5 || d.factor === 2 || adj === 2) continue; // borné : la cible n'est pas atteignable
        near(assert, d.adjusted.kcal, d.budget, 0.011 * d.budget);
        near(assert, d.delta, 0, 0.011 * d.budget);
        checked += 1;
      }
    }
  }
  assert.ok(checked > 30, `${checked} cas vérifiés`);
  // jour fixe : rien à réaligner
  const plan = P.generateWeek(ctx, { seed: 1 });
  assert.equal(P.realignedDayAdjust(ctx, plan, plan.days.findIndex((d) => d.cheat)), 1);
});

test('conservation des ajustements (P5) : « Regénérer ce jour », changement de calories actives ou de cheat meal, nouvelle génération, « Semaine type »', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const base = P.generateWeek(ctx, { seed: 31 });
  const mine = P.removeMealAt(P.removeMealAt(withAdjust(base, 0.9, { 0: 1.2, 1: 0.8, 3: 1.4 }), 0, 1), 3, 0);
  const snap = JSON.stringify(mine);
  // « Regénérer ce jour » : ajustements gardés (semaine et jour), repas retirés du jour vidés, les autres jours intacts (retraits compris)
  const reg = P.regenerateDay(ctx, mine, 0, { seed: 5 });
  assert.equal(reg.adjust, 0.9);
  assert.equal(reg.days[0].adjust, 1.2);
  assert.deepEqual(reg.days[0].removed, []);
  assert.deepEqual(reg.days.filter((_, j) => j !== 0), mine.days.filter((_, j) => j !== 0));
  assert.equal(reg.days[3].removed.length, 1);
  // calories actives : un petit changement garde les repas, l'ajustement et les retraits du jour ; un tirage complet (ici : facteur permis réduit à ×1)
  // remet l'ajustement du jour à ×1 et vide ses retraits. Celui de la semaine et des autres jours reste dans les deux cas.
  const small = P.setDayActive(ctx, mine, 3, mine.days[3].active + 10, { seed: 5 });
  assert.equal(small.days[3].adjust, 1.4);
  assert.equal(small.days[3].removed.length, 1);
  assert.deepEqual(small.days[3].meals, mine.days[3].meals);
  assert.equal(small.adjust, 0.9);
  const strict = { ...ctx, config: { ...ctx.config, planner: { ...ctx.config.planner, keep: { factorMin: 1, factorMax: 1 } } } };
  const other = mine.days[3].active === 1125 ? 375 : 1125;
  const typ = P.setDayActive(strict, mine, 3, other, { seed: 5 });
  assert.equal(typ.days[3].active, other);
  assert.equal(typ.days[3].adjust, 1);
  assert.deepEqual(typ.days[3].removed, []);
  assert.equal(typ.adjust, 0.9);
  assert.equal(typ.days[0].adjust, 1.2);
  assert.equal(typ.days[0].removed.length, 1);
  assert.equal(P.setDayActive(ctx, mine, 3, mine.days[3].active), mine, 'mêmes calories actives : rien ne change (ajustement et retraits gardés)');
  const cheat = P.setDayCheat(ctx, mine, 1, true, { seed: 5 });
  assert.equal(cheat.days[1].cheat, true);
  assert.equal(cheat.days[1].adjust, 1);
  assert.equal(cheat.days[0].adjust, 1.2);
  assert.equal(P.setDayCheat(ctx, mine, 3, false), mine, 'déjà sans cheat meal : rien ne change');
  // nouvelle génération : ajustement de la semaine et des jours dont les calories actives et le cheat meal n'ont pas changé gardés, aucun repas retiré repris
  const days = mine.days.map((d) => ({ active: d.active, cheat: d.cheat }));
  const carried = P.carryAdjust(P.generateWeek(ctx, { seed: 99, days }), mine);
  assert.equal(carried.adjust, 0.9);
  assert.deepEqual(carried.days.map((d) => d.adjust), mine.days.map((d) => d.adjust));
  assert.ok(carried.days.every((d) => d.removed.length === 0));
  const changed = P.carryAdjust(P.generateWeek(ctx, { seed: 99, days: days.map((d, j) => (j === 1 ? { ...d, active: d.active + 100 } : d)) }), mine);
  assert.equal(changed.days[1].adjust, 1, 'calories actives changées : ajustement du jour à ×1');
  assert.equal(changed.days[0].adjust, 1.2);
  assert.equal(changed.adjust, 0.9);
  // « Semaine type » (reset) : la génération repart de ×1 partout et sans repas retiré
  const reset = P.generateWeek(ctx, { seed: 99 });
  assert.equal(reset.adjust, 1);
  assert.ok(reset.days.every((d) => d.adjust === 1 && d.removed.length === 0));
  assert.equal(P.carryAdjust(reset, null), reset);
  assert.equal(JSON.stringify(mine), snap, 'aucun planning passé en paramètre n\'est modifié');
});

test('curseurs : le planning se relit identique après sanitizePlan quelles que soient les valeurs enregistrées', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const opts = { adjust: w.config.planner.adjust };
  const plan = withAdjust(P.generateWeek(ctx, { seed: 10 }), 1.07, { 1: 0.55, 4: 1.99 });
  const again = P.sanitizePlan(JSON.parse(JSON.stringify(plan)), opts);
  assert.deepEqual(again, plan);
  assert.deepEqual(P.clampAdjust(w.config, 'week', 3), 1.25);
  assert.deepEqual(P.clampAdjust(w.config, 'day', 0), 1);
  assert.deepEqual(P.clampAdjust(w.config, 'day', '1.234'), 1.23);
});

test('jour de cheat meal : l\'ajustement du jour s\'applique aussi au bloc, comme aux autres jours (jusqu\'à ×3), et « Réaligner » le ramène à ×1', async () => {
  const w = await world();
  const ctx = plannerCtx(w, FICTIVE);
  let checked = 0;
  for (const seed of SEEDS.slice(0, 20)) {
    const plan = P.generateWeek(ctx, { seed });
    const i = plan.days.findIndex((d) => d.cheat);
    const ref = P.viewPlan(ctx, plan).days[i];
    if (ref.items.length !== 1) continue; // bloc seul : rien d'autre que le bloc à ajuster
    for (const dk of [0.5, 0.8, 1.5, 3]) {
      const d = P.viewPlan(ctx, withAdjust(plan, 1, { [i]: dk })).days[i];
      near(assert, d.items[0].factor, dk, 1e-12);
      near(assert, d.adjusted.kcal, ref.adjusted.kcal * dk, 1e-6);
      near(assert, d.delta, d.adjusted.kcal - d.budget, 1e-9);
    }
    const week = P.viewPlan(ctx, withAdjust(plan, 1.2, { [i]: 1.5 })).days[i];
    near(assert, week.items[0].factor, 1.8, 1e-12); // semaine et jour se cumulent aussi sur le bloc
    assert.equal(P.realignedDayAdjust(ctx, withAdjust(plan, 1, { [i]: 2 }), i), r2(ref.budget / ref.fixedKcal));
    checked += 1;
  }
  assert.ok(checked > 0, 'au moins une graine avec un jour de cheat meal réduit au bloc');
});
