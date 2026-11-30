import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../src/calc.js';
import { FICTIVE, FICTIVE_F, near, world } from '../helpers.mjs';

const flat = (s) => s.replace(/\s/g, ' '); // espaces insécables → espace

const sameMacros = (a, b) => { for (const k of C.MACRO_KEYS) near(assert, a[k], b[k], 1e-9); };

test('profil : vide par défaut, aucune cible tant qu\'il est incomplet', async () => {
  const { config } = await world();
  const p = C.emptyProfile();
  for (const v of Object.values(p)) assert.ok(v === null || v === '', 'aucune valeur pré-remplie');
  assert.equal(C.profileStatus(p).complete, false);
  assert.deepEqual(C.profileStatus(p).missing, ['poids', 'sexe', 'âge', 'taille']);
  assert.equal(C.targetFor(config.dayTypes[0], p, config), null);
  assert.ok(Object.values(C.allTargets(p, config)).every((t) => t === null));
  assert.deepEqual(C.profileStatus({ ...p, weightKg: 70, restingKcal: 1700 }), { complete: true, missing: [] });
});

test('Mifflin-St Jeor et dépense hors entraînement (profils fictifs)', async () => {
  const { config } = await world();
  const c = config.calc;
  assert.equal(C.bmr(FICTIVE, c), 10 * 75 + 6.25 * 180 - 5 * 30 + 5);
  assert.equal(C.bmr(FICTIVE_F, c), 10 * 60 + 6.25 * 165 - 5 * 40 - 161);
  near(assert, C.restKcal(FICTIVE, c), 1730 * 1.2);
  assert.equal(C.restKcal({ ...FICTIVE, restingKcal: 1900 }, c), 1900); // valeur Garmin : aucun facteur ajouté
});

test('calories actives de référence par type de sortie', async () => {
  const { config } = await world();
  assert.equal(C.activeKcal('courte', FICTIVE, config), 375);
  assert.equal(C.activeKcal('moyenne', FICTIVE, config), 1125);
  assert.equal(C.activeKcal('longue', FICTIVE, config), 1500);
  assert.equal(C.activeKcal('longue', { ...FICTIVE, longActiveKcal: 2000 }, config), 2000);
  assert.equal(C.activeKcal(null, FICTIVE, config), 0);
});

test('cibles par type de journée (profil fictif)', async () => {
  const { config } = await world();
  const by = Object.fromEntries(config.dayTypes.map((d) => [d.id, d]));
  const rest = C.targetFor(by.repos, FICTIVE, config);
  near(assert, rest.kcal, 2076);
  near(assert, rest.protein.min, 112.5);
  near(assert, rest.protein.max, 135);
  near(assert, rest.fat, 82.5);
  near(assert, rest.carbs, (2076 - 4 * 123.75 - 9 * 82.5) / 4);
  near(assert, C.targetFor(by['veille-longue'], FICTIVE, config).kcal, 2076 * 1.1);
  near(assert, C.targetFor(by.moyenne, FICTIVE, config).expenditure, 2076 + 1125);
  near(assert, C.targetFor(by.longue, { ...FICTIVE, longActiveKcal: 2000 }, config).expenditure, 2076 + 2000);
  near(assert, C.targetFor(by['lendemain-plaisir'], FICTIVE, config).kcal, (2076 + 375) * 0.92);
  const t = C.targetFor(by.courte, { ...FICTIVE, restingKcal: 1800 }, config);
  near(assert, t.rest, 1800);
  near(assert, t.expenditure, 1800 + 375);
  for (const d of config.dayTypes) assert.ok(C.targetFor(d, FICTIVE, config).carbs > 100, d.id);
});

test('ajustement à la cible : facteur global par pas de 1 % (ou du pas donné)', () => {
  assert.equal(C.fitFactor(2000, 2400), 1.2);
  assert.equal(C.fitFactor(2000, 2188), 1.09);
  assert.equal(C.fitFactor(2000, 2160), 1.08);
  assert.equal(C.fitFactor(2000, 2160, 0.05), 1.1);
  assert.equal(C.fitFactor(2000, 1000), 0.5);
  assert.equal(C.fitFactor(2000, 9000), 2);
  assert.equal(C.fitFactor(0, 2000), 1);
});

test('journées types : totaux, repas incomplets ignorés, bilan hebdomadaire', async () => {
  const w = await world();
  for (const d of w.days.days) {
    const { totals, missing } = C.dayTotals(d.items.map(([meal, factor]) => ({ meal, factor })), w.mealIdx);
    assert.equal(missing.length, 0, d.id);
    assert.ok(totals.kcal > 1500, d.id);
  }
  const gone = await world({ deleted: ['banane'] });
  const r = C.dayTotals([{ meal: 'col-banane-beurre-cacahuetes', factor: 1 }, { meal: 'col-dattes-amandes', factor: 2 }], gone.mealIdx);
  assert.deepEqual(r.missing, ['col-banane-beurre-cacahuetes']);
  near(assert, r.totals.kcal, 2 * gone.mealIdx.get('col-dattes-amandes').totals.kcal);

  const noTargets = C.weekReport(w.days.week, w.days.days, w.mealIdx, null, w.config.dayTypes);
  assert.equal(noTargets.rows.length, 7);
  assert.equal(noTargets.balance, null);
  const targets = C.allTargets(FICTIVE, w.config);
  const rep = C.weekReport(w.days.week, w.days.days, w.mealIdx, targets, w.config.dayTypes);
  assert.ok(Number.isFinite(rep.balance));
  assert.ok(Math.abs(rep.balance) < 7 * 400, `bilan hebdomadaire proche de l'équilibre : ${Math.round(rep.balance)} kcal`);
  assert.ok(rep.rows.find((x) => x.day.id === 'j-cheat').delta > 0, 'le cheat meal dépasse la cible du jour');
});

test('dayTotals : resolved passe avant l\'index, sans resolved le résultat est inchangé ; fmtPct', async () => {
  const w = await world();
  const m = w.meals.find((x) => !x.cheat && x.lines.some((l) => l.kind === 'food'));
  const t = C.withQuantities(m, new Map([[m.lines.findIndex((l) => l.kind === 'food'), m.lines.find((l) => l.kind === 'food').qty * 2]]));
  const plain = C.dayTotals([{ meal: m.id, factor: 1.5 }], w.mealIdx);
  const tuned = C.dayTotals([{ meal: m.id, factor: 1.5, resolved: t }], w.mealIdx);
  sameMacros(plain.totals, C.scale(m.totals, 1.5));
  sameMacros(tuned.totals, C.scale(t.totals, 1.5));
  assert.ok(tuned.totals.kcal > plain.totals.kcal);
  assert.deepEqual(C.dayTotals([{ meal: 'inconnu', factor: 1, resolved: m }], new Map()).missing, [], 'resolved suffit sans repas dans l\'index');
  assert.equal(flat(C.fmtPct(1.4)), '+40 %');
  assert.equal(flat(C.fmtPct(0.75)), '-25 %');
  assert.equal(flat(C.fmtPct(1)), '0 %');
  assert.ok(C.fmtPct(1.4).includes(' %'));
});

test('lipides en g/kg : 1,1 au repos, interpolés jusqu\'à 750 kcal actives, 1,0 au-delà', async () => {
  const { config } = await world();
  const f = (a) => C.fatPerKg(a, config.calc);
  assert.equal(f(0), 1.1);
  near(assert, f(375), 1.05);
  assert.equal(f(750), 1.0);
  assert.equal(f(1500), 1.0);
  near(assert, f(150), 1.1 - 0.1 * 0.2);
  for (const bad of [-50, NaN, undefined, null, '375']) assert.equal(f(bad), 1.1, `${bad} lu comme 0`);
});

test('dayTarget : mêmes cibles que targetFor pour un jour sans bonus (profil fictif)', async () => {
  const { config } = await world();
  const by = Object.fromEntries(config.dayTypes.map((d) => [d.id, d]));
  for (const [id, active, fatPerKg] of [['repos', 0, 1.1], ['moyenne', 1125, 1.0], ['longue', 1500, 1.0]]) {
    const old = C.targetFor(by[id], FICTIVE, config);
    const t = C.dayTarget({ active, cheat: false }, FICTIVE, config);
    for (const k of ['rest', 'active', 'expenditure', 'kcal', 'fat', 'carbs', 'carbsPerKg', 'fiber']) near(assert, t[k], old[k], 1e-9);
    for (const k of ['min', 'max', 'mid']) near(assert, t.protein[k], old.protein[k], 1e-9);
    near(assert, t.fat, fatPerKg * 75);
    assert.equal(t.demand, t.expenditure);
  }
  const rest = C.dayTarget({ active: 0, cheat: false }, FICTIVE, config);
  near(assert, rest.kcal, 2076);
  near(assert, rest.carbs, (2076 - 4 * 123.75 - 9 * 82.5) / 4);
  const t = C.dayTarget({ active: 375, cheat: false }, { ...FICTIVE, restingKcal: 1800 }, config);
  near(assert, t.rest, 1800);
  near(assert, t.expenditure, 1800 + 375);
  near(assert, t.fat, 75 * 1.05);
  near(assert, C.dayTarget({ active: 2000, cheat: false }, FICTIVE, config).expenditure, 2076 + 2000);
});

test('dayTarget : budget donné, jour de cheat meal, entrées invalides, profil incomplet', async () => {
  const { config } = await world();
  const budget = C.dayTarget({ active: 375, cheat: false }, FICTIVE, config, 2300);
  assert.equal(budget.kcal, 2300);
  near(assert, budget.demand, 2076 + 375);
  near(assert, budget.carbs, (2300 - 4 * 123.75 - 9 * 75 * 1.05) / 4);
  near(assert, budget.fiber, 14 * 2.3);
  assert.equal(C.dayTarget({ active: 375, cheat: false }, FICTIVE, config, null).kcal, budget.demand, 'kcal null : la demande');
  const lowCarbs = C.dayTarget({ active: 0, cheat: false }, FICTIVE, config, 500);
  assert.equal(lowCarbs.carbs, 0, 'glucides jamais négatifs');
  assert.equal(C.dayTarget({ active: 0, cheat: true }, FICTIVE, config).kcal, 3000, 'demande plancher du cheat meal');
  near(assert, C.dayTarget({ active: 1500, cheat: true }, FICTIVE, config).demand, 2076 + 1500);
  assert.equal(C.dayTarget({ active: 0, cheat: true, cheatKcal: 3400 }, FICTIVE, config).demand, 3400);
  assert.equal(C.dayTarget({ active: 0, cheat: 'oui' }, FICTIVE, config).demand, 2076, 'cheat : booléen strict');
  for (const bad of [-100, NaN, undefined]) assert.equal(C.dayTarget({ active: bad, cheat: false }, FICTIVE, config).active, 0);
  assert.equal(C.dayTarget({ active: 375, cheat: false }, C.emptyProfile(), config), null);
  assert.equal(C.dayTarget({ active: 375, cheat: false }, { ...FICTIVE, weightKg: null }, config), null);
});
