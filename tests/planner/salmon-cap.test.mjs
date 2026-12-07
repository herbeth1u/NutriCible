// tests/planner/salmon-cap.test.mjs : plafond de saumon (`planner.rules.maxSalmonMeals`) : tirage, régénération d'un jour, jour de cheat meal, avertissement d'audit, remplacement d'un repas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveMeal } from '../../src/calc.js';
import * as P from '../../src/planner.js';
import { stateOf } from '../../src/planner/pool.js';
import { FICTIVE, FICTIVE_F, FICTIVE_LEGER, FICTIVE_LOURD, plannerCtx, rulesWarnings, world } from '../helpers.mjs';

const PROFILES = [FICTIVE, FICTIVE_F, FICTIVE_LEGER, FICTIVE_LOURD];
const SEEDS = Array.from({ length: 50 }, (_, i) => i * 7919 + 1);
const DEJ = 'dej-saumon-pamplemousse';
const DIN = 'din-saumon-butternut-riz';

const withMax = (ctx, max) => ({ ...ctx, config: { ...ctx.config, planner: { ...ctx.config.planner, rules: { ...ctx.config.planner.rules, maxSalmonMeals: max } } } });
const salmonIn = (ctx, plan) => plan.days.flatMap((d) => d.meals).filter(([, id]) => P.isSalmon(ctx.mealIdx.get(id), ctx.config)).length;
const slotIndex = (plan, di, slot) => plan.days[di].meals.findIndex(([s]) => s === slot);
const warning = (ctx, plan) => P.viewPlan(ctx, plan).warnings.find((x) => x.code === 'salmon');

/** Le planning sans aucun repas au saumon : chacun est remplacé par un repas du même créneau qui n'en contient pas. */
function withoutSalmon(ctx, plan) {
  let next = plan;
  plan.days.forEach((d, di) => d.meals.forEach(([slot, id], mi) => {
    if (!P.isSalmon(ctx.mealIdx.get(id), ctx.config)) return;
    const other = ctx.meals.find((m) => m.category === slot && !m.cheat && !P.isSalmon(m, ctx.config));
    next = P.replacePlanMealAt(next, di, mi, other.id);
  }));
  return next;
}
/** Le planning sans saumon, puis un repas au saumon à chaque emplacement `[jour, créneau, repas]`. */
function withSalmonAt(ctx, plan, spots) {
  let next = withoutSalmon(ctx, plan);
  for (const [di, slot, id] of spots) next = P.replacePlanMealAt(next, di, slotIndex(next, di, slot), id);
  return next;
}

test('200 semaines (4 profils fictifs × 50 graines) : 0, 1 ou 2 repas au saumon, jamais 3, aucun avertissement alimentaire', async () => {
  const w = await world();
  for (const profile of PROFILES) {
    const ctx = plannerCtx(w, profile);
    for (const seed of SEEDS) {
      const plan = P.generateWeek(ctx, { seed });
      const n = salmonIn(ctx, plan);
      assert.ok(n <= 2, `graine ${seed} : ${n} repas au saumon`);
      assert.deepEqual(rulesWarnings(P.viewPlan(ctx, plan)), [], `graine ${seed}`);
    }
  }
});

test('semaine sans saumon : aucun avertissement d\'audit', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const plan = withoutSalmon(ctx, P.generateWeek(ctx, { seed: 3 }));
  assert.equal(salmonIn(ctx, plan), 0);
  assert.equal(warning(ctx, plan), undefined);
});

test('maxSalmonMeals: 0 : aucun repas au saumon tiré, jours de cheat meal compris', async () => {
  const w = await world();
  const ctx = withMax(plannerCtx(w), 0);
  for (const seed of SEEDS.slice(0, 20)) {
    const plan = P.generateWeek(ctx, { seed });
    assert.equal(salmonIn(ctx, plan), 0, `graine ${seed}`);
    assert.equal(warning(ctx, plan), undefined, `graine ${seed}`);
  }
});

test('maxSalmonMeals: 3 : jusqu\'à 3 repas, l\'audit ne se plaint qu\'à 4', async () => {
  const w = await world();
  const ctx = withMax(plannerCtx(w), 3);
  let most = 0;
  for (const seed of SEEDS) {
    const plan = P.generateWeek(ctx, { seed });
    most = Math.max(most, salmonIn(ctx, plan));
    assert.ok(salmonIn(ctx, plan) <= 3, `graine ${seed}`);
  }
  assert.ok(most <= 3);
  const base = P.generateWeek(ctx, { seed: 1 });
  const three = withSalmonAt(ctx, base, [[0, 'Déjeuner', DEJ], [1, 'Dîner', DIN], [3, 'Déjeuner', DEJ]]);
  assert.equal(warning(ctx, three), undefined);
  const four = P.replacePlanMealAt(three, 4, slotIndex(three, 4, 'Dîner'), DIN);
  assert.equal(warning(ctx, four).text, 'Saumon : 4 repas cette semaine (maximum 3).');
});

test('planning à la main avec 3 repas au saumon : avertissement « Saumon : 3 repas cette semaine (maximum 2). »', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const base = P.generateWeek(ctx, { seed: 1 });
  const two = withSalmonAt(ctx, base, [[0, 'Déjeuner', DEJ], [1, 'Dîner', DIN]]);
  assert.equal(warning(ctx, two), undefined, '2 repas : le plafond est tenu');
  const w3 = warning(ctx, P.replacePlanMealAt(two, 3, slotIndex(two, 3, 'Déjeuner'), DEJ));
  assert.deepEqual([w3.day, w3.level, w3.text], [null, 'warn', 'Saumon : 3 repas cette semaine (maximum 2).']);
});

test('un repas avec deux lignes de saumon compte pour 1', async () => {
  const w = await world();
  const src = w.mealIdx.get(DIN);
  const double = resolveMeal({ ...src.def, id: 'test-double-saumon', name: 'Double saumon', items: [...src.def.items, ['saumon', 50]], origin: 'recueil' }, w.ctx);
  assert.equal(double.lines.filter((l) => l.id === 'saumon').length, 2);
  const meals = [...w.meals, double];
  const ctx = plannerCtx(w, FICTIVE, { meals });
  const plan = withSalmonAt(ctx, P.generateWeek(ctx, { seed: 1 }), [[0, 'Déjeuner', DEJ], [1, 'Dîner', double.id]]);
  assert.equal(stateOf(ctx, plan, -1).salmon, 2);
  assert.equal(warning(ctx, plan), undefined);
});

test('jour de cheat meal avec un repas au saumon + 2 repas au saumon ordinaires : total 3, avertissement', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const plan = withoutSalmon(ctx, P.generateWeek(ctx, { seed: 1 }));
  const cheat = plan.days.findIndex((d) => d.cheat);
  assert.ok(cheat >= 0, 'précondition : un jour de cheat meal');
  const withCheat = { ...plan, days: plan.days.map((d, i) => (i === cheat ? { ...d, meals: [...d.meals, ['Dîner', DIN]] } : d)) };
  const ordinary = [0, 1].filter((i) => i !== cheat);
  const full = P.replacePlanMealAt(P.replacePlanMealAt(withCheat, ordinary[0], slotIndex(withCheat, ordinary[0], 'Déjeuner'), DEJ), ordinary[1], slotIndex(withCheat, ordinary[1], 'Déjeuner'), DEJ);
  assert.equal(stateOf(ctx, full, -1).salmon, 3);
  assert.equal(warning(ctx, full).text, 'Saumon : 3 repas cette semaine (maximum 2).');
});

test('regenerateDay : 2 repas au saumon au plus, quel que soit le saumon déjà au planning', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  for (const others of [1, 2]) {
    const spots = [[0, 'Déjeuner', DEJ], [1, 'Dîner', DIN]].slice(0, others);
    for (const seed of SEEDS.slice(0, 10)) {
      const base = withSalmonAt(ctx, P.generateWeek(ctx, { seed }), spots);
      for (const day of [3, 4, 5, 6]) {
        const plan = P.replacePlanMealAt(base, day, slotIndex(base, day, 'Dîner'), DIN); // le jour à regénérer porte lui aussi un saumon
        for (let k = 0; k < 3; k += 1) {
          const next = P.regenerateDay(ctx, plan, day, { seed: seed + k });
          const total = salmonIn(ctx, next);
          assert.ok(total <= 2, `${others} saumon ailleurs, jour ${day}, graine ${seed} : ${total} repas`);
          if (others === 2) assert.equal(salmonIn(ctx, { days: [next.days[day]] }), 0, 'le plafond est atteint ailleurs : le jour n\'en prend plus');
        }
      }
    }
  }
});

test('swapIssues : pastille « Plafond de saumon » quand 2 repas au saumon sont déjà présents hors du repas remplacé', async () => {
  const w = await world();
  const ctx = plannerCtx(w, FICTIVE);
  const base = P.generateWeek(ctx, { seed: 5 });
  const one = withSalmonAt(ctx, base, [[0, 'Déjeuner', DEJ]]);
  const two = withSalmonAt(ctx, base, [[0, 'Déjeuner', DEJ], [1, 'Dîner', DIN]]);
  const at = slotIndex(two, 3, 'Dîner');
  const dinner = w.mealIdx.get(DIN);
  const cap = { code: 'salmon', label: 'Plafond de saumon', level: 'warn' };
  assert.deepEqual(P.swapIssues(ctx, two, 3, at, dinner).filter((i) => i.level === 'warn'), [cap]);
  assert.equal(P.swapCandidates(ctx, two, 3, at).some((m) => P.isSalmon(m, w.config)), false, 'un repas au saumon n\'est pas proposé');
  assert.deepEqual(P.swapIssues(ctx, one, 3, slotIndex(one, 3, 'Dîner'), dinner).filter((i) => i.level === 'warn'), [], 'un seul saumon présent : permis');
  // choisir le repas signalé est permis : l'audit affiche ensuite l'avertissement de semaine
  assert.equal(warning(ctx, P.replacePlanMealAt(two, 3, at, DIN)).text, 'Saumon : 3 repas cette semaine (maximum 2).');
});

test('swapIssues : échanger un repas au saumon contre un autre repas au saumon ne pose aucun problème (le repas remplacé n\'est pas compté)', async () => {
  const w = await world();
  const ctx = plannerCtx(w, FICTIVE);
  const dinners = w.meals.filter((m) => m.category === 'Dîner' && P.isSalmon(m, w.config));
  assert.ok(dinners.length >= 2);
  const two = withSalmonAt(ctx, P.generateWeek(ctx, { seed: 5 }), [[0, 'Déjeuner', DEJ], [1, 'Dîner', dinners[0].id]]);
  const at = slotIndex(two, 1, 'Dîner');
  assert.deepEqual(P.swapIssues(ctx, two, 1, at, dinners[1]).filter((i) => i.level === 'warn'), []);
  assert.ok(P.swapCandidates(ctx, two, 1, at).some((m) => m.id === dinners[1].id), 'proposé : le plafond reste tenu après l\'échange');
});
