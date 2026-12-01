// tests/planner/numeric-rules.test.mjs : sélection par seuils numériques (lot 2) — créneaux, ordre de la journée, lait + cacao, pools, relâchement.
// Un jour de test est un jour `probe` { active: a, cheat: false } dont les calories actives valent exactement `a` : les bornes se vérifient au kcal près.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../src/calc.js';
import * as P from '../../src/planner.js';
import { baseFilter, emptyState, poolFor } from '../../src/planner/pool.js';
import { DAYS, plannerCtx, world } from '../helpers.mjs';

const PE = 'Petit-déjeuner';
const DE = 'Déjeuner';
const CO = 'Collation';
const EF = "Pendant l'effort";
const RE = 'Récupération';
const DI = 'Dîner';
const probe = (a, cheat = false) => ({ active: a, cheat });

/** Contexte dont le jour `probe` a exactement `a` kcal actives. `patch` surcharge `config.planner.activity` ou `rules`. */
function at(w, a, { activity = {}, milkFrom } = {}) {
  const base = plannerCtx(w, null);
  const planner = { ...w.config.planner, activity: { ...w.config.planner.activity, ...activity } };
  if (milkFrom != null) planner.rules = { ...planner.rules, milkCocoa: { ...planner.rules.milkCocoa, fromActive: milkFrom } };
  return { ...base, config: { ...w.config, planner }, probe: probe(a) };
}
const names = (list) => list.join(' > ');

test('créneaux : un jour de a kcal actives a Pendant l\'effort dès 200, Récupération dès 800 (10 % × a / 4 ≥ 20 g), sortie le matin dès 1 000', async () => {
  const w = await world();
  const day = [PE, DE, CO, DI];
  const evening = (...extra) => [PE, DE, CO, ...extra, DI];
  const cases = [
    [0, day],
    [199, day],
    [199.9, day],
    [200, evening(EF)],
    [749, evening(EF)],
    [750, evening(EF)],
    [799, evening(EF)],
    [799.9, evening(EF)],
    [800, evening(EF, RE)],
    [999, evening(EF, RE)],
    [999.9, evening(EF, RE)],
    [1000, [PE, EF, RE, DE, CO, DI]],
    [1500, [PE, EF, RE, DE, CO, DI]],
    [2500, [PE, EF, RE, DE, CO, DI]],
  ];
  for (const [a, expected] of cases) assert.equal(names(P.slotsFor(at(w, a), probe(a))), names(expected), `a = ${a}`);
});

test('créneaux optionnels : la collation toujours, Pendant l\'effort tant que a < 750 ; la récupération est obligatoire quand elle existe', async () => {
  const w = await world();
  const opt = (a) => P.optionalSlots(at(w, a), probe(a));
  for (const a of [0, 199]) assert.deepEqual(opt(a), [CO], `a = ${a}`);
  for (const a of [200, 400, 749, 749.9]) assert.deepEqual(opt(a), [CO, EF], `a = ${a}`);
  for (const a of [750, 800, 1000, 1500, 2500]) assert.deepEqual(opt(a), [CO], `a = ${a} : effort obligatoire`);
  assert.ok(!P.optionalSlots(at(w, 1500), probe(1500)).includes(RE));
  // les seuils viennent de la config : requiredFrom relevé, l'effort reste optionnel plus haut
  assert.deepEqual(P.optionalSlots(at(w, 900, { activity: { effort: { ...w.config.planner.activity.effort, requiredFrom: 1200 } } }), probe(900)), [CO, EF]);
  // un jour fixe (cheat meal) : le repas plaisir seul, rien d'optionnel, quel que soit a
  const ctx = plannerCtx(w, null);
  for (const a of [0, 375, 1500]) {
    assert.deepEqual(P.slotsFor(ctx, probe(a, true)), ['Repas plaisir']);
    assert.deepEqual(P.optionalSlots(ctx, probe(a, true)), []);
  }
});

test('activeOf : les calories actives du jour, 0 si absentes, négatives ou illisibles ; indépendantes du profil et du cheat meal', async () => {
  const w = await world();
  for (const ctx of [plannerCtx(w, null), plannerCtx(w)]) { // aucune dépendance au profil : le jour porte ses calories actives
    assert.equal(P.activeOf(probe(0)), 0);
    assert.equal(P.activeOf(probe(375)), 375);
    assert.equal(P.activeOf(probe(1500, true)), 1500);
    assert.equal(P.slotsFor(ctx, probe(1500)).includes(RE), true);
  }
  for (const bad of [-5, NaN, undefined, null, '375', Infinity]) assert.equal(P.activeOf({ active: bad, cheat: false }), bad === Infinity ? 0 : 0, `${bad}`);
  assert.equal(P.activeOf(null), 0);
});

test('lait + cacao : autorisé dès milkCocoa.fromActive (750) kcal actives, 749 non', async () => {
  const w = await world();
  assert.equal(w.config.planner.rules.milkCocoa.fromActive, 750);
  for (const [a, ok] of [[0, false], [374, false], [749, false], [749.9, false], [750, true], [751, true], [1500, true]]) assert.equal(P.milkCocoaAllowed(at(w, a), probe(a)), ok, `a = ${a}`);
  assert.equal(P.milkCocoaAllowed(at(w, 749, { milkFrom: 700 }), probe(749)), true, 'seuil lu dans la config');
  const milkCocoa = w.meals.filter((m) => P.hasMilkCocoa(m, w.config) && m.category === RE);
  assert.ok(milkCocoa.length >= 2);
  const pool = (ctx) => poolFor(ctx, ctx.probe, RE, { ...baseFilter(ctx, emptyState(ctx, { days: [] })), numeric: false });
  assert.ok(pool(at(w, 800)).some((m) => milkCocoa.includes(m)), 'a = 800 : lait + cacao dans le pool');
  assert.ok(pool(at(w, 800, { milkFrom: 900 })).every((m) => !milkCocoa.includes(m)), 'seuil à 900 : absent du pool de a = 800');
});

/** Pool d'un créneau pour un jour de `a` kcal actives, filtres numériques actifs (`numeric`) ou relâchés. */
const poolOf = (ctx, slot, numeric = true) => poolFor(ctx, ctx.probe, slot, { ...baseFilter(ctx, emptyState(ctx, { days: [] })), numeric });

test('pool : au petit-déjeuner d\'un jour long (a ≥ 1 000) seuls les repas « OK avant effort », pas en dessous', async () => {
  const w = await world();
  const label = w.config.autoTags.okBeforeEffort.label;
  const all = w.meals.filter((m) => m.category === PE && !m.incomplete && !m.cheat);
  assert.ok(all.some((m) => !m.autoTags.includes(label)), 'le recueil contient des petits-déjeuners non digestes');
  const long = poolOf(at(w, 1000), PE);
  assert.ok(long.length >= 5 && long.every((m) => m.autoTags.includes(label)));
  assert.ok(poolOf(at(w, 999), PE).some((m) => !m.autoTags.includes(label)), 'a = 999 : pas encore un jour long');
  assert.ok(poolOf(at(w, 1000), PE, false).some((m) => !m.autoTags.includes(label)), 'filtre relâché : tous les petits-déjeuners');
});

test('pool : déjeuner et dîner d\'un jour long d\'au moins bigMealMinKcal (700) kcal affichées', async () => {
  const w = await world();
  const min = w.config.planner.activity.bigMealMinKcal;
  assert.equal(min, 700);
  for (const slot of [DE, DI]) {
    const long = poolOf(at(w, 1000), slot);
    assert.ok(long.length > 0 && long.every((m) => C.roundDisplay(m.totals.kcal) >= min), `${slot} : tous ≥ ${min} kcal`);
    const short = poolOf(at(w, 999), slot);
    assert.ok(short.some((m) => C.roundDisplay(m.totals.kcal) < min), `${slot} : a = 999, pas de minimum`);
    assert.ok(poolOf(at(w, 1000), slot, false).some((m) => C.roundDisplay(m.totals.kcal) < min), `${slot} : relâché`);
  }
  // la borne se lit sur la valeur affichée : un repas à 699,6 kcal s'affiche 700, il passe
  const near = { ...w.meals.find((m) => m.category === DE && !m.cheat), id: 'borne', totals: { ...w.meals[0].totals, kcal: 699.6 } };
  const ctx = at(w, 1000);
  const withNear = { ...ctx, meals: [near] };
  assert.deepEqual(poolOf(withNear, DE).map((m) => m.id), ['borne']);
  assert.deepEqual(poolOf({ ...withNear, meals: [{ ...near, totals: { ...near.totals, kcal: 699.4 } }] }, DE), []);
});

test('pool : Pendant l\'effort = les 3 repas dont les kcal sont les plus proches de 0,6 × a ; Récupération = les 3 aux glucides les plus proches de 0,1 × a / 4', async () => {
  const w = await world();
  const { effort, recovery } = w.config.planner.activity;
  assert.deepEqual([effort.share, effort.candidates, recovery.carbShare], [0.6, 3, 0.1]);
  const order = (cat, of, goal) => w.meals.filter((m) => m.category === cat && !m.incomplete && !m.cheat)
    .sort((x, y) => Math.abs(of(x) - goal) - Math.abs(of(y) - goal) || (x.id < y.id ? -1 : 1)).slice(0, 3).map((m) => m.id);
  for (const a of [375, 1000, 1500, 2500]) {
    const ctx = at(w, a);
    const ids = (slot) => poolOf(ctx, slot).map((m) => m.id).sort();
    assert.deepEqual(ids(EF), order(EF, (m) => m.totals.kcal, 0.6 * a).sort(), `effort, a = ${a}`);
    if (P.slotsFor(ctx, ctx.probe).includes(RE)) assert.deepEqual(ids(RE), order(RE, (m) => m.totals.carbs, (0.1 * a) / 4).sort(), `récupération, a = ${a}`);
  }
  // un autre nombre de candidats se lit dans la config
  assert.equal(poolOf(at(w, 1500, { activity: { effort: { ...effort, candidates: 5 } } }), EF).length, 5);
  assert.ok(poolOf(at(w, 1500), EF, false).length > 3, 'relâché : tous les repas d\'effort');
});

test('pool : les 3 plus proches sont les mêmes toute la semaine (calculés avant les plafonds de répétition) ; ceux déjà pris ne sont pas remplacés', async () => {
  const w = await world();
  const ctx = at(w, 1500);
  const first = poolOf(ctx, EF);
  assert.equal(first.length, 3);
  const taken = { ...baseFilter(ctx, emptyState(ctx, { days: [] })), taken: new Set([first[0].id]), numeric: true };
  const after = poolFor(ctx, ctx.probe, EF, taken).map((m) => m.id);
  assert.deepEqual(after.sort(), first.slice(1).map((m) => m.id).sort(), 'un repas pris sort du pool sans qu\'un repas plus éloigné ne le remplace');
});

test('pool : sur un jour de cheat meal, seuls les blocs cheat meal ; jamais un bloc cheat meal ailleurs', async () => {
  const w = await world();
  const ctx = plannerCtx(w, null);
  const cheatDt = probe(375, true);
  const f = baseFilter(ctx, emptyState(ctx, { days: [] }));
  const pool = poolFor(ctx, cheatDt, 'Repas plaisir', f);
  assert.ok(pool.length >= 2 && pool.every((m) => m.cheat));
  assert.deepEqual(pool.map((m) => m.id).sort(), w.meals.filter((m) => m.cheat).map((m) => m.id).sort());
  for (const slot of [PE, DE, CO, EF, RE, DI]) assert.ok(poolFor(ctx, probe(1500), slot, f).every((m) => !m.cheat), slot);
});

test('relâchement : sans repas sous le seuil, le tirage garde le créneau (filtres numériques relâchés avant tout autre assouplissement)', async () => {
  const w = await world();
  // un recueil sans petit-déjeuner « OK avant effort » : le jour long tire quand même un petit-déjeuner, jamais un créneau vide
  const label = w.config.autoTags.okBeforeEffort.label;
  const meals = w.meals.filter((m) => !(m.category === PE && m.autoTags.includes(label)));
  const ctx = plannerCtx(w, null, { meals });
  const plan = P.generateWeek(ctx, { seed: 3, days: [DAYS.longue, DAYS.repos, DAYS.longue, DAYS.repos, DAYS.longue, DAYS.repos, DAYS.repos] });
  for (const d of plan.days.filter((x) => x.active === 1500)) assert.ok(d.meals.some(([slot]) => slot === PE), 'petit-déjeuner tiré');
  const view = P.viewPlan(ctx, plan);
  assert.ok(!view.warnings.some((x) => x.code === 'empty-slot'));
});
