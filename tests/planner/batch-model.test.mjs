// tests/planner/batch-model.test.mjs : plats à manger en plusieurs fois dans l'état de la semaine, le plafond par repas, la variété et l'audit.
// Repas fictifs uniquement (aucun repas du recueil n'a `batchParts`) : un planning tiré sur le recueil dont on remplace des dîners par leurs parts.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { resolveMeal } from '../../src/calc.js';
import { baseFilter, emptyState, poolFor, stateOf } from '../../src/planner/pool.js';
import { mandatorySlotCount } from '../../src/planner/variety.js';
import { FICTIVE, plannerCtx, world } from '../helpers.mjs';

const clone = (x) => structuredClone(x);
const DINNER = 'din-poulet-courgette-champignons';
const SALMON = 'din-saumon-poireau-pommes-de-terre';
const SLOT = 'Dîner';
const codes = (view) => view.warnings.map((x) => x.code);
const withPlanner = (w, patch) => ({ ...w, config: { ...w.config, planner: { ...w.config.planner, ...patch(w.config.planner) } } });

/** Repas fictif tiré d'un repas du recueil (même catégorie), avec les champs de `extra`. */
const fictive = (w, id, extra = {}, from = DINNER) => resolveMeal({ ...clone(w.mealIdx.get(from).def), id, name: `Plat fictif ${id}`, ...extra, origin: 'recueil' }, w.ctx);

/** Contexte (profil fictif) dont les repas comptent aussi les repas fictifs `extra`, et un planning tiré sur le recueil seul. */
async function setup({ planner = (p) => p, seed = 1, extra = [] } = {}) {
  const w = withPlanner(await world(), planner);
  const fics = extra.map(([id, parts, from]) => fictive(w, id, parts ? { batchParts: parts } : {}, from));
  const plan = P.generateWeek(plannerCtx(w, FICTIVE), { seed });
  const ctx = plannerCtx(w, FICTIVE, { meals: [...w.meals, ...fics] });
  return { w, ctx, plan, fics };
}
/** Le planning avec, sur les jours `days` (jours ordinaires), le dîner remplacé par le repas `id`. */
function put(plan, id, days) {
  const next = clone(plan);
  for (const i of days) {
    assert.ok(!next.days[i].cheat, `le jour ${i} est ordinaire`);
    next.days[i].meals = next.days[i].meals.map(([slot, was]) => [slot, slot === SLOT ? id : was]);
  }
  return next;
}
const ordinary = (plan) => plan.days.flatMap((d, i) => (d.cheat ? [] : [i]));

test('stateOf : les parts d\'un plat en plusieurs fois sont comptées à part, hors répétitions', async () => {
  const { ctx, plan } = await setup({ extra: [['fic-a', 3], ['fic-b', 2]] });
  const [a, b, c, d, e, f] = ordinary(plan);
  // trois parts de fic-a, plus trois autres dîners distincts
  const dinners = ctx.meals.filter((m) => m.category === SLOT && !m.cheat && !m.batchParts).slice(0, 3).map((m) => m.id);
  let p = put(plan, 'fic-a', [a, b, c]);
  [d, e, f].forEach((day, k) => { p = put(p, dinners[k], [day]); });
  const state = stateOf(ctx, p, -1);
  assert.deepEqual(state.batch, { 'fic-a': 3 });
  assert.ok(!state.counts.has('fic-a'), 'les parts ne sont pas dans les occurrences par repas');
  assert.ok(dinners.every((id) => state.counts.get(id) === 1));
  assert.ok(state.used.has('fic-a'), 'le plat est présent dans la semaine');
  // sans ces trois dîners, les répétitions et les occurrences sont les mêmes : les parts n'y comptent pour rien
  const without = clone(p);
  for (const i of [a, b, c]) without.days[i].meals = without.days[i].meals.filter(([slot]) => slot !== SLOT);
  const bare = stateOf(ctx, without, -1);
  assert.equal(state.repeats, bare.repeats);
  assert.deepEqual([...state.counts], [...bare.counts]);
  assert.ok(!codes(P.viewPlan(ctx, p)).includes('variety'));
  // deux plats différents : comptés séparément
  const two = put(put(p, 'fic-b', [d, e]), 'fic-a', [a, b, c]);
  assert.deepEqual(stateOf(ctx, two, -1).batch, { 'fic-a': 3, 'fic-b': 2 });
  // le jour exclu n'est pas compté ; sans plat en plusieurs fois, `batch` est vide
  assert.deepEqual(stateOf(ctx, p, a).batch, { 'fic-a': 2 });
  assert.deepEqual(stateOf(ctx, plan, -1).batch, {});
  assert.deepEqual(emptyState(ctx, plan).batch, {});
});

test('stateOf : un repas ordinaire répété compte comme avant, ses répétitions consomment le budget', async () => {
  const { ctx, plan } = await setup({ extra: [['fic-a', 3]] });
  const [a, b, c] = ordinary(plan);
  const base = stateOf(ctx, plan, -1);
  const ord = ctx.meals.find((m) => m.category === SLOT && !m.cheat && !m.batchParts).id;
  const rep = stateOf(ctx, put(plan, ord, [a, b, c]), -1);
  assert.equal(rep.counts.get(ord), 3);
  assert.ok(rep.repeats >= 2);
  const parts = stateOf(ctx, put(plan, 'fic-a', [a, b, c]), -1);
  assert.ok(parts.repeats < rep.repeats, 'trois parts ne sont pas deux répétitions');
  assert.ok(parts.repeats <= base.repeats, 'ni une répétition de plus qu\'avant');
});

test('stateOf : un plat au saumon en parts compte autant de repas au saumon que de parts', async () => {
  const { ctx, plan } = await setup({ extra: [['fic-s', 3, SALMON]] });
  const [a, b, c] = ordinary(plan);
  const none = clone(plan);
  for (const d of none.days) d.meals = d.meals.filter(([, id]) => !P.isSalmon(ctx.mealIdx.get(id), ctx.config));
  assert.equal(stateOf(ctx, none, -1).salmon, 0);
  assert.equal(stateOf(ctx, put(none, 'fic-s', [a, b, c]), -1).salmon, 3);
});

test('poolFor : maxPerMeal ne s\'applique pas à un plat en plusieurs fois', async () => {
  const { ctx, plan } = await setup({ extra: [['fic-a', 3], ['fic-o', 0]] });
  const day = { active: 0, cheat: false };
  const cap = ctx.config.planner.variety.maxPerMeal;
  const f = { ...baseFilter(ctx, emptyState(ctx, plan), { allowBatch: true }), counts: new Map([['fic-a', cap + 3], ['fic-o', cap]]), repeatsLeft: 0 };
  const ids = poolFor(ctx, day, SLOT, f).map((m) => m.id);
  assert.ok(ids.includes('fic-a'), 'le plat en parts reste candidat, quel que soit son compte');
  assert.ok(!ids.includes('fic-o'), 'un repas ordinaire au plafond est écarté');
  const taken = poolFor(ctx, day, SLOT, { ...f, taken: new Set(['fic-a']) }).map((m) => m.id);
  assert.ok(!taken.includes('fic-a'), 'mais jamais deux fois le même jour');
  assert.ok(!poolFor(ctx, day, SLOT, { ...f, allowBatch: false }).some((m) => m.id === 'fic-a'), 'sans allowBatch, un plat en plusieurs fois n\'est jamais candidat');
});

test('varietyBudget : les créneaux obligatoires occupés par des parts sont déduits', async () => {
  const { ctx, plan } = await setup({ extra: [['fic-a', 3]] });
  const [a, b, c] = ordinary(plan);
  const before = mandatorySlotCount(ctx, plan.days);
  assert.equal(mandatorySlotCount(ctx, put(plan, 'fic-a', [a, b, c]).days), before - 3);
  assert.equal(P.varietyBudget(ctx, plan.days), Math.floor((1 - ctx.config.planner.variety.minDistinctShare) * before + 1e-9));
  assert.equal(mandatorySlotCount(ctx, [{ active: 0, cheat: false }]), mandatorySlotCount(ctx, [{ active: 0, cheat: false, meals: [] }]), 'un jour sans repas : rien à déduire');
});

test('auditPlan : trois parts du même plat avec maxPerMeal: 2, pas de repeat-cap ; trois fois un repas ordinaire, repeat-cap', async () => {
  const { ctx, plan } = await setup({ planner: (p) => ({ variety: { ...p.variety, maxPerMeal: 2 } }), extra: [['fic-a', 3], ['fic-o', 0]] });
  const [a, b, c] = ordinary(plan);
  const spread = clone(plan);
  for (const d of spread.days) { const seen = new Set(); d.meals = d.meals.filter(([, id]) => !seen.has(id) && seen.add(id)); }
  assert.equal(ctx.config.planner.variety.maxPerMeal, 2);
  const parts = P.viewPlan(ctx, put(spread, 'fic-a', [a, b, c]));
  assert.ok(!codes(parts).includes('repeat-cap'));
  assert.ok(!codes(parts).includes('batch'), 'trois parts sur trois');
  const ord = P.viewPlan(ctx, put(spread, 'fic-o', [a, b, c]));
  const cap = ord.warnings.find((x) => x.code === 'repeat-cap');
  assert.ok(cap && cap.level === 'info' && /Plat fictif fic-o/.test(cap.text) && /3 fois/.test(cap.text));
});

test('auditPlan : les parts ne comptent pas dans les repas distincts', async () => {
  // part distincte minimale de 100 % : la moindre répétition est un avertissement « variety »
  const { ctx, plan } = await setup({ planner: (p) => ({ variety: { ...p.variety, minDistinctShare: 1 } }), extra: [['fic-a', 3], ['fic-o', 0]] });
  const [a, b, c] = ordinary(plan);
  const distinct = clone(plan);
  const all = ctx.meals.filter((m) => !m.cheat);
  const used = new Set();
  for (const d of distinct.days) if (!d.cheat) d.meals = d.meals.map(([slot]) => { const m = all.find((x) => x.category === slot && !x.batchParts && !used.has(x.id)); used.add(m.id); return [slot, m.id]; });
  assert.ok(!codes(P.viewPlan(ctx, distinct)).includes('variety'), 'semaine de repas tous distincts');
  assert.ok(!codes(P.viewPlan(ctx, put(distinct, 'fic-a', [a, b, c]))).includes('variety'), 'trois parts ne sont pas trois fois le même repas');
  assert.ok(codes(P.viewPlan(ctx, put(distinct, 'fic-o', [a, b, c]))).includes('variety'), 'le même repas ordinaire trois fois : avertissement');
});

test('auditPlan : « batch » quand le plat n\'est pas présent en batchParts parts', async () => {
  const { ctx, plan } = await setup({ extra: [['fic-a', 3]] });
  const days = ordinary(plan);
  const text = (n) => P.viewPlan(ctx, put(plan, 'fic-a', days.slice(0, n))).warnings.filter((x) => x.code === 'batch');
  assert.deepEqual(text(0), [], '0 part : aucun avertissement');
  assert.deepEqual(text(3), [], '3 parts sur 3 : aucun avertissement');
  const two = text(2);
  assert.equal(two.length, 1);
  assert.equal(two[0].text, '« Plat fictif fic-a » : 2 parts sur 3.');
  assert.equal(two[0].level, 'warn');
  assert.equal(two[0].day, null);
  assert.equal(text(4)[0].text, '« Plat fictif fic-a » : 4 parts sur 3.');
  assert.equal(text(1)[0].text, '« Plat fictif fic-a » : 1 part sur 3.');
});

test('auditPlan : deux plats en parts sont contrôlés séparément', async () => {
  const { ctx, plan } = await setup({ extra: [['fic-a', 3], ['fic-b', 2]] });
  const [a, b, c, d, e] = ordinary(plan);
  const ok = put(put(plan, 'fic-a', [a, b, c]), 'fic-b', [d, e]);
  assert.ok(!codes(P.viewPlan(ctx, ok)).includes('batch'));
  const bad = put(put(plan, 'fic-a', [a, b]), 'fic-b', [c, d, e]);
  const texts = P.viewPlan(ctx, bad).warnings.filter((x) => x.code === 'batch').map((x) => x.text);
  assert.deepEqual(texts, ['« Plat fictif fic-a » : 2 parts sur 3.', '« Plat fictif fic-b » : 3 parts sur 2.']);
});

test('auditPlan : un plat au saumon en 3 parts avec maxSalmonMeals: 2 : avertissement salmon, en plus de batch si besoin', async () => {
  const { ctx, plan } = await setup({ planner: (p) => ({ rules: { ...p.rules, maxSalmonMeals: 2 } }), extra: [['fic-s', 3, SALMON]] });
  const none = clone(plan);
  for (const d of none.days) d.meals = d.meals.filter(([, id]) => !P.isSalmon(ctx.mealIdx.get(id), ctx.config));
  const days = ordinary(plan);
  const view = (n) => P.viewPlan(ctx, put(none, 'fic-s', days.slice(0, n)));
  const three = view(3);
  assert.ok(three.warnings.some((x) => x.code === 'salmon' && /3 repas/.test(x.text)), 'trois parts au saumon : trois repas');
  assert.ok(!codes(three).includes('batch'));
  const two = view(2);
  assert.ok(!codes(two).includes('salmon'), 'deux parts : sous le plafond');
  assert.ok(codes(two).includes('batch'));
  const four = view(4);
  assert.ok(codes(four).includes('salmon') && codes(four).includes('batch'));
});

test('sans batchParts, rien ne change : même état, mêmes avertissements', async () => {
  const { ctx, plan } = await setup({ extra: [['fic-o', 0]] });
  const state = stateOf(ctx, plan, -1);
  assert.deepEqual(state.batch, {});
  assert.deepEqual([...state.used].sort(), [...state.counts.keys()].sort());
  assert.ok(!codes(P.viewPlan(ctx, plan)).includes('batch'));
});
