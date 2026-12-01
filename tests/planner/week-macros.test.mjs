// tests/planner/week-macros.test.mjs : bilan hebdomadaire des macros (lot 2) — `week.macros`, avertissement « macro-week », seconde passe.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { MACRO_ORDER, WEEK_MIN, balanceWeekMacros, weekMacros } from '../../src/planner/week-macros.js';
import { readDays } from '../../src/planner/read.js';
import { effectiveWeek } from '../../src/week.js';
import { FICTIVE, FICTIVE_F, FICTIVE_LEGER, FICTIVE_LOURD, plannerCtx, tuneCtx, world } from '../helpers.mjs';

const PROFILES = { homme: FICTIVE, femme: FICTIVE_F, léger: FICTIVE_LEGER, lourd: FICTIVE_LOURD };
const SEEDS = Array.from({ length: 20 }, (_, i) => i * 7919 + 1);

test('bilan : un champ par macro (apports, cible, ratio, manque) et la liste des macros sous leur seuil', async () => {
  const w = await world();
  const ctx = plannerCtx(w, FICTIVE);
  const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed: 4 }));
  const m = view.week.macros;
  assert.deepEqual(MACRO_ORDER, ['protein', 'carbs', 'fiber', 'fat']);
  assert.deepEqual(WEEK_MIN, { protein: 1, carbs: 0.9, fiber: 0.95, fat: 0.2 });
  for (const k of MACRO_ORDER) {
    assert.ok(m[k].intake >= 0 && m[k].target > 0, k);
    assert.equal(m[k].min, WEEK_MIN[k]);
    assert.equal(m[k].ok, m[k].missing < 1e-6, `${k} : ok ⇔ aucun manque`);
    assert.deepEqual(m.short.includes(k), !m[k].ok, `${k} : listé dans short ⇔ sous le seuil`);
  }
  // les apports sont ceux de la semaine lue : la somme des jours
  for (const k of ['protein', 'carbs', 'fiber', 'fat']) assert.ok(Math.abs(m[k].intake - view.days.reduce((s, d) => s + d.adjusted[k], 0)) < 1e-6, `${k} : apports de la semaine`);
  assert.ok(Math.abs(m.protein.target - view.days.reduce((s, d) => s + d.target.protein.min, 0)) < 1e-6, 'protéines : somme des minima du jour');
});

test('bilan : sans profil complet aucune cible, donc pas de bilan (week.macros null) ni d\'avertissement', async () => {
  const w = await world();
  const ctx = plannerCtx(w, null);
  const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed: 4 }));
  assert.equal(view.week.macros, null);
  assert.ok(!view.warnings.some((x) => x.code === 'macro-week'));
});

test('bilan : le seuil se lit sur les apports (fabriqué) — au-dessus ok, en dessous manque exact en grammes', async () => {
  const w = await world();
  const ctx = plannerCtx(w, FICTIVE);
  const plan = P.generateWeek(ctx, { seed: 4 });
  const days = readDays(ctx, plan, P.planBalance(ctx, plan));
  const base = weekMacros(ctx, days);
  const scaled = (k) => days.map((d) => ({ ...d, adjusted: { ...d.adjusted, [k]: (d.adjusted[k] * base.protein.target * 2) / Math.max(base[k].intake, 1) } }));
  assert.ok(weekMacros(ctx, scaled('protein')).protein.ok, 'protéines au double du minimum : ok');
  const low = days.map((d) => ({ ...d, adjusted: { ...d.adjusted, protein: (d.adjusted.protein * 0.5 * base.protein.target) / base.protein.intake } }));
  const lowM = weekMacros(ctx, low);
  assert.ok(!lowM.protein.ok && lowM.short[0] === 'protein', 'protéines à la moitié du minimum : manque, en tête de la liste');
  assert.ok(Math.abs(lowM.protein.missing - 0.5 * base.protein.target) < 1e-6, 'manque = minimum − apports');
});

test('affichage : un manque restant après la seconde passe est toujours un avertissement « macro-week », un par macro, jamais masqué', async () => {
  const w = await world();
  let withShort = 0;
  for (const [name, profile] of Object.entries(PROFILES)) {
    // semaine type par défaut, et semaine sans cheat meal : les retouches seules ne tiennent pas lipides et glucides ensemble (spécifications)
    const base = plannerCtx(w, profile);
    for (const ctx of [base, { ...base, week: effectiveWeek(base.week, base.week.map((d) => ({ active: d.active, cheat: false }))) }]) for (const seed of SEEDS) {
      const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed }));
      const warn = view.warnings.filter((x) => x.code === 'macro-week');
      assert.equal(warn.length, view.week.macros.short.length, `${name}, graine ${seed} : un avertissement par macro en manque`);
      assert.ok(warn.every((x) => x.level === 'warn' && x.day === null), 'avertissement de semaine');
      if (warn.length) withShort += 1;
    }
  }
  assert.ok(withShort > 0, 'au moins un manque affiché sur l\'échantillon : l\'avertissement est bien exercé');
});

test('minimum de protéines : jamais une semaine sous le minimum de protéines (4 profils × 20 graines, semaine type par défaut)', async () => {
  const w = await world();
  for (const [name, profile] of Object.entries(PROFILES)) {
    const ctx = plannerCtx(w, profile);
    for (const seed of SEEDS) {
      const m = P.viewPlan(ctx, P.generateWeek(ctx, { seed })).week.macros;
      assert.ok(m.protein.ok, `${name}, graine ${seed} : protéines ${m.protein.intake.toFixed(0)} g pour un minimum de ${m.protein.target.toFixed(0)} g`);
    }
  }
});

test('seconde passe : rejouée sur une semaine déjà équilibrée, elle ne dégrade jamais le bilan (ordre de priorité) et ne touche pas aux repas', async () => {
  const w = await world();
  const lack = (m) => MACRO_ORDER.map((k) => (m[k].ok ? 0 : Math.max(0, m[k].min - m[k].ratio) / m[k].min));
  const notWorse = (after, before) => { for (let i = 0; i < after.length; i += 1) if (Math.abs(after[i] - before[i]) > 1e-6) return after[i] < before[i]; return true; };
  for (const [name, profile] of Object.entries(PROFILES)) {
    const ctx = tuneCtx(plannerCtx(w, profile), true);
    for (const seed of SEEDS.slice(0, 8)) {
      const plan = P.generateWeek(ctx, { seed });
      const balance = P.planBalance(ctx, plan);
      const before = lack(weekMacros(ctx, readDays(ctx, plan, balance)));
      const again = JSON.parse(JSON.stringify(plan));
      balanceWeekMacros(ctx, again, balance);
      assert.ok(notWorse(lack(weekMacros(ctx, readDays(ctx, again, balance))), before), `${name}, graine ${seed} : bilan dégradé par la seconde passe`);
      assert.deepEqual(again.days.map((d) => d.meals), plan.days.map((d) => d.meals), 'les repas ne changent pas');
    }
  }
});

test('seconde passe : elle ne retouche ni le cheat meal ni le repas d\'effort, et respecte le plafond de lignes par jour', async () => {
  const w = await world();
  const ctx = tuneCtx(plannerCtx(w, FICTIVE_F), true);
  const { maxTweaks, excludeCategories } = w.config.planner.tune;
  for (const seed of SEEDS) {
    const plan = P.generateWeek(ctx, { seed });
    for (const d of plan.days) {
      const tweaks = d.tweaks ?? [];
      assert.ok(tweaks.length <= maxTweaks, `${seed}, ${d.label} : ${tweaks.length} lignes`);
      if (d.cheat) assert.deepEqual(tweaks, [], 'jour de cheat meal inchangé');
      for (const [, id] of tweaks) assert.ok(!excludeCategories.includes(ctx.mealIdx.get(id).category), `${seed} : repas exclu retouché`);
    }
  }
});

test('retouche désactivée : pas de seconde passe, le bilan est quand même affiché', async () => {
  const w = await world();
  const off = tuneCtx(plannerCtx(w, FICTIVE), false);
  const plan = P.generateWeek(off, { seed: 4 });
  assert.ok(plan.days.every((d) => !d.tweaks));
  const view = P.viewPlan(off, plan);
  assert.ok(view.week.macros);
  assert.equal(view.warnings.filter((x) => x.code === 'macro-week').length, view.week.macros.short.length);
});
