import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../src/calc.js';
import * as P from '../../src/planner.js';
import { FICTIVE, FICTIVE_F, near, plannerCtx, world } from '../helpers.mjs';
import { effectiveWeek } from '../../src/week.js';

const PROFILES = {
  homme: FICTIVE,
  femme: FICTIVE_F,
  léger: { ...FICTIVE_F, weightKg: 52, heightCm: 160 },
  lourd: { ...FICTIVE, weightKg: 95, heightCm: 190, age: 25 },
  'dépense saisie': { sex: '', age: null, heightCm: null, weightKg: 70, weightMinKg: null, weightMaxKg: null, restingKcal: 1650, activeShortcuts: [null, null, null, null] },
  'sans profil': null,
};
const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 1);
const codes = (view) => view.warnings.map((x) => x.code);
/** Même contexte avec une semaine type modifiée : `patch` = { rang: { active?, cheat? } }. */
const withWeek = (ctx, patch) => ({ ...ctx, week: effectiveWeek(ctx.week, ctx.week.map((d, i) => ({ active: d.active, cheat: d.cheat, ...(patch[i] ?? {}) }))) });
const WEEKS = { 'sans cheat meal': { 2: { cheat: false } }, 'un cheat meal': {}, 'deux cheat meals': { 5: { cheat: true } } };

test('créneaux : un repas par créneau du jour (calories actives), dans l\'ordre, avec la bonne catégorie', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed: 11 }));
  for (const d of view.days) {
    const day = { active: d.active, cheat: d.cheat };
    const planned = d.cheat ? P.slotOrder(ctx, day) : P.slotsFor(ctx, day);
    assert.deepEqual(d.items.map((it) => it.slot), planned.filter((s) => d.items.some((it) => it.slot === s)), d.label); // créneaux optionnels omis exceptés, ordre conservé
    for (const s of P.slotsFor(ctx, day).filter((x) => !P.optionalSlots(ctx, day).includes(x))) assert.ok(d.items.some((it) => it.slot === s), `${d.label} : « ${s} » obligatoire`);
    for (const it of d.items) assert.equal(it.meal.category, it.slot, d.label);
  }
  const by = Object.fromEntries(view.days.map((d) => [d.label, d.items.map((it) => it.slot)]));
  assert.ok(!by.Dimanche.includes('Pendant l\'effort') && !by.Dimanche.includes('Récupération'), 'pas d\'effort ni de récupération un jour sans sortie');
  assert.ok(by.Samedi.includes('Pendant l\'effort') && by.Samedi.includes('Récupération'));
  assert.equal(by.Dimanche.filter((s) => s === 'Collation').length, 1, 'une seule collation');
  assert.equal(by.Mercredi[0], 'Repas plaisir');
});

test('jour cheat meal : le bloc « Repas plaisir » à ×1 (3 000 kcal), la demande est son kcal ou la dépense, le surplus est remboursé sur les autres jours', async () => {
  const w = await world();
  for (const profile of [FICTIVE, FICTIVE_F, PROFILES.léger]) {
    const ctx = plannerCtx(w, profile);
    const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed: 5 }));
    const cheat = view.days.find((d) => d.cheat);
    assert.ok(cheat.items[0].meal.cheat);
    assert.equal(cheat.items[0].slot, 'Repas plaisir');
    near(assert, cheat.demand, Math.max(3000, cheat.expenditure), 1e-6);
    near(assert, cheat.budget, cheat.demand, 1e-6);
    near(assert, cheat.cut, 0, 1e-9);
    if (cheat.items.length === 1) { assert.equal(cheat.factor, 1); near(assert, cheat.adjusted.kcal, 3000, 1); assert.equal(cheat.scalable, false); }
    for (const d of view.days.filter((x) => !x.cheat)) assert.ok(d.budget <= d.demand + 1e-9 || d.bonus > 0, `${d.label} : budget ≤ demande sauf bonus de la veille`);
  }
});

test('budget : somme des budgets = dépenses + surplus non remboursé (profils fictifs, semaines à 0, 1 et 2 cheat meals), facteur dans [0,5 ; 2]', async () => {
  const w = await world();
  for (const [name, profile] of Object.entries(PROFILES).filter(([, p]) => p)) {
    for (const [weekName, patch] of Object.entries(WEEKS)) {
      const ctx = withWeek(plannerCtx(w, profile), patch);
      for (const seed of SEEDS.slice(0, 8)) {
        const label = `${name}, ${weekName}, graine ${seed}`;
        const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed }));
        near(assert, view.days.reduce((s, d) => s + d.budget, 0), view.week.expenditure + view.week.unrepaid, 1e-6);
        near(assert, view.week.budgetTotal, view.week.expenditure + view.week.unrepaid, 1e-6);
        near(assert, view.week.repaid + view.week.unrepaid, view.week.surplus, 1e-6);
        for (const d of view.days) {
          assert.ok(d.factor >= 0.5 && d.factor <= 2, `${label} ${d.label} : facteur ${d.factor}`);
          near(assert, d.delta, d.adjusted.kcal - d.budget, 1e-9);
          if (d.scalable) assert.ok(Math.abs(d.delta) <= (w.config.planner.step / 2) * d.scaled.kcal + 1, `${label} ${d.label} : ${Math.round(d.adjusted.kcal)} kcal pour un budget de ${Math.round(d.budget)}`);
          if (d.cheat) assert.equal(d.cut, 0, 'jamais de coupe sur un jour de cheat meal');
        }
        assert.ok(view.week.unrepaid >= 0);
        assert.equal(view.week.status, Math.abs(view.week.balance) <= w.config.planner.balanceTolerance * view.week.expenditure ? 'maintien' : view.week.balance > 0 ? 'surplus' : 'déficit');
        if (view.week.unrepaid === 0) assert.ok(Math.abs(view.week.balance) < 0.03 * view.week.expenditure, `${label} : solde ${Math.round(view.week.balance)} kcal`);
      }
    }
  }
});

test('budget : le facteur du jour est un multiple du pas (1 %) ; le bilan additionne les jours ajustés', async () => {
  const w = await world();
  const ctx = plannerCtx(w, PROFILES.lourd);
  const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed: 8 }));
  assert.equal(w.config.planner.step, 0.01);
  for (const d of view.days) near(assert, Math.round(d.factor / 0.01) * 0.01, d.factor, 1e-9);
  near(assert, view.days.reduce((s, d) => s + d.expenditure, 0), view.week.expenditure, 1e-6);
  const sumK = view.days.reduce((s, d) => s + d.adjusted.kcal, 0);
  near(assert, view.week.total.kcal, sumK, 1e-6);
  near(assert, view.week.average, sumK / 7, 1e-6);
  for (const k of C.MACRO_KEYS) near(assert, view.week.total[k], view.days.reduce((s, d) => s + d.adjusted[k], 0), 1e-6);
  near(assert, view.week.balance, sumK - view.week.expenditure, 1e-6);
});

test('sans profil : le planning se génère (repas choisis près des calories actives du jour), sans budget, facteur ×1 ni solde', async () => {
  const w = await world();
  const ctx = plannerCtx(w, null);
  const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed: 4 }));
  assert.deepEqual(view.warnings, []);
  for (const d of view.days) { assert.equal(d.budget, null); assert.equal(d.delta, null); assert.equal(d.factor, 1); assert.equal(d.target, null); }
  assert.equal(view.week.balance, null);
  assert.equal(view.week.expenditure, null);
  assert.equal(view.week.status, null);
  for (const d of view.days.filter((x) => !x.cheat)) assert.ok(Math.abs(d.totals.kcal / (w.config.planner.fallbackRestKcal + d.active) - 1) < 0.25, `${d.label} proche du repos générique + calories actives`);
});

test('plusieurs tirages, le meilleur est gardé : un jour tiré est plus proche de son budget que la moyenne des tirages', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const single = { ...ctx, config: { ...w.config, planner: { ...w.config.planner, attempts: 1 } } };
  const gap = (c) => SEEDS.slice(0, 25).reduce((s, seed) => {
    const v = P.viewPlan(c, P.generateWeek(c, { seed }));
    return s + v.days.filter((d) => !d.cheat).reduce((a, d) => a + Math.abs(d.totals.kcal / d.budget - 1), 0);
  }, 0);
  assert.ok(gap(ctx) < 0.7 * gap(single), 'avec 60 tirages le facteur de portion nécessaire reste plus proche de ×1');
});
