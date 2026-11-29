import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { FICTIVE, near, plannerCtx, world } from '../helpers.mjs';

const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 1);
const codes = (view) => view.warnings.map((x) => x.code);
/** Repas à légumineuses d'un planning lu par viewPlan : nombre total et nombre de jours distincts. */
const legumes = (view, config) => {
  const perDay = view.days.map((d) => d.items.filter((it) => it.meal && P.isLegume(it.meal, config)).length);
  return { meals: perDay.reduce((a, b) => a + b, 0), days: perDay.filter((n) => n > 0).length };
};

test('regenerateDay : seul le jour change, les règles de la semaine restent tenues', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  for (const seed of SEEDS.slice(0, 20)) {
    const plan = P.generateWeek(ctx, { seed });
    for (const i of [0, 1, 3, 4, 5, 6]) {
      const next = P.regenerateDay(ctx, plan, i, { seed: seed + 100 + i });
      assert.deepEqual(next.days.filter((_, j) => j !== i), plan.days.filter((_, j) => j !== i), `jour ${i} : les autres ne bougent pas`);
      assert.equal(next.days[i].seed, seed + 100 + i);
      assert.equal(next.days[i].dayType, plan.days[i].dayType);
      assert.deepEqual(P.viewPlan(ctx, next).warnings, [], `graine ${seed}, jour ${i}`);
    }
  }
});

test('regenerateDay : le minimum de repas à légumineuses reste tenu pour chaque jour regénéré, cheat meal compris', async () => {
  const w = await world();
  const min = w.config.planner.rules.minLegumeMeals;
  for (const profile of [FICTIVE, null]) {
    const ctx = plannerCtx(w, profile);
    for (const seed of SEEDS.slice(0, 20)) {
      const plan = P.generateWeek(ctx, { seed });
      for (let i = 0; i < plan.days.length; i += 1) {
        for (const k of [0, 1]) {
          const view = P.viewPlan(ctx, P.regenerateDay(ctx, plan, i, { seed: seed + 31 * k + i }));
          assert.ok(legumes(view, w.config).meals >= min, `graine ${seed}, jour ${i}`);
          assert.ok(!codes(view).includes('legume'), `graine ${seed}, jour ${i}`);
        }
      }
    }
  }
});

test('regenerateDay : reproductible avec une graine, graine suivante dérivée sinon, jour fixe : un autre cheat meal ou le même', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const plan = P.generateWeek(ctx, { seed: 77 });
  assert.deepEqual(P.regenerateDay(ctx, plan, 5, { seed: 1 }), P.regenerateDay(ctx, plan, 5, { seed: 1 }));
  const auto = P.regenerateDay(ctx, plan, 5);
  assert.equal(auto.days[5].seed, P.mixSeed(plan.days[5].seed, 1));
  assert.deepEqual(auto, P.regenerateDay(ctx, plan, 5));
  const cheat = P.regenerateDay(ctx, plan, 2, { seed: 3 });
  assert.equal(cheat.days[2].meals.length, 1);
  assert.equal(P.regenerateDay(ctx, plan, 99), plan, 'jour inconnu : rien ne change');
});

test('regenerateDay : le saumon de la semaine ne disparaît pas quand on regénère le seul jour qui en avait', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const sal = (id) => P.isSalmon(ctx.mealIdx.get(id), w.config);
  let checked = 0;
  for (const seed of SEEDS.slice(0, 20)) {
    const plan = JSON.parse(JSON.stringify(P.generateWeek(ctx, { seed })));
    const first = plan.days.findIndex((d) => d.meals.some(([, id]) => sal(id)));
    if (first < 0) continue;
    // un repas au saumon peut revenir : on le remplace partout ailleurs par un repas du même créneau, accepté par le type de journée
    plan.days.forEach((d, i) => {
      if (i === first) return;
      const accepted = P.contextsFor(w.config, P.dayTypeOf(w.config, d.dayType));
      d.meals = d.meals.map(([slot, id]) => {
        if (!sal(id)) return [slot, id];
        const other = ctx.meals.find((m) => m.category === slot && !m.cheat && !P.isSalmon(m, w.config) && m.contexts.some((c) => accepted.includes(c)));
        return [slot, other ? other.id : id];
      });
    });
    const only = P.viewPlan(ctx, plan).days.filter((d) => d.items.some((it) => P.isSalmon(it.meal, w.config)));
    if (only.length !== 1) continue;
    for (let k = 0; k < 4; k += 1) {
      const next = P.regenerateDay(ctx, plan, only[0].index, { seed: seed + k });
      assert.ok(!codes(P.viewPlan(ctx, next)).includes('salmon'), `graine ${seed}`);
    }
    checked += 1;
  }
  assert.ok(checked > 0, 'au moins un cas de saumon unique rencontré');
});

test('setDayType : le jour change de type et est regénéré, les autres gardent leurs repas, les budgets se rééquilibrent', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const plan = P.generateWeek(ctx, { seed: 21 });
  const next = P.setDayType(ctx, plan, 6, 'moyenne', { seed: 5 });
  assert.equal(next.days[6].dayType, 'moyenne');
  assert.deepEqual(next.days.slice(0, 6), plan.days.slice(0, 6));
  const view = P.viewPlan(ctx, next);
  assert.deepEqual(view.warnings, []);
  assert.deepEqual(view.days[6].items.map((it) => it.slot), P.slotsFor(w.config, view.days[6].dayType));
  near(assert, view.week.budgetTotal, view.week.expenditure, 1e-6);
  const before = P.viewPlan(ctx, plan);
  assert.notEqual(view.days[0].budget, before.days[0].budget, 'les budgets des autres jours changent');
  assert.equal(P.setDayType(ctx, plan, 6, 'dimanche'), plan, 'même type : rien ne change');
  assert.equal(P.setDayType(ctx, plan, 6, 'inconnu'), plan);
});

test('setDayType : un jour devient cheat meal (bloc fixe de 3 000 kcal) puis redevient un jour ordinaire', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const plan = P.generateWeek(ctx, { seed: 30 });
  const two = P.setDayType(ctx, plan, 0, 'cheat', { seed: 1 });
  let view = P.viewPlan(ctx, two);
  assert.equal(view.days.filter((d) => d.fixed).length, 2);
  assert.equal(view.days[0].items.length, 1);
  assert.notEqual(view.days[0].items[0].id, view.days[2].items[0].id, 'les deux cheat meals sont différents (aucune répétition)');
  assert.deepEqual(view.warnings, []);
  near(assert, view.week.budgetTotal, view.week.expenditure, 1e-6);
  const back = P.setDayType(ctx, two, 2, 'repos', { seed: 2 });
  view = P.viewPlan(ctx, back);
  assert.equal(view.days.filter((d) => d.fixed).length, 1);
  assert.deepEqual(view.warnings, []);
});

test('setDayType : jamais d\'autre jour modifié ; vers un jour ordinaire le minimum de légumineuses est tenu, vers un cheat meal seul l\'avertissement signale un manque', async () => {
  const w = await world();
  const min = w.config.planner.rules.minLegumeMeals;
  for (const profile of [FICTIVE, null]) {
    const ctx = plannerCtx(w, profile);
    for (const seed of SEEDS.slice(0, 15)) {
      const plan = P.generateWeek(ctx, { seed });
      for (let i = 0; i < plan.days.length; i += 1) {
        const others = (p) => p.days.filter((_, j) => j !== i);
        if (plan.days[i].dayType !== 'cheat') {
          const cheat = P.setDayType(ctx, plan, i, 'cheat', { seed });
          const view = P.viewPlan(ctx, cheat);
          assert.deepEqual(others(cheat), others(plan), `graine ${seed}, jour ${i} → cheat : les autres jours ne bougent pas`);
          const count = legumes(view, w.config).meals;
          assert.equal(codes(view).includes('legume'), count < min, `graine ${seed}, jour ${i} → cheat : avertissement si et seulement si sous le minimum`);
        }
        const longue = P.setDayType(ctx, plan, i, 'longue', { seed: seed + 1 });
        if (longue === plan) continue;
        assert.deepEqual(others(longue), others(plan), `graine ${seed}, jour ${i} → longue : les autres jours ne bougent pas`);
        assert.ok(legumes(P.viewPlan(ctx, longue), w.config).meals >= min, `graine ${seed}, jour ${i} → longue`);
      }
    }
  }
});

test('regenerateDay : le jour tiré reçoit directement la légumineuse qui manque à la semaine, sans toucher aux autres jours', async () => {
  const w = await world();
  const min = w.config.planner.rules.minLegumeMeals;
  // la plupart des déjeuners du recueil contiennent une légumineuse : on neutralise celles au-delà des huit premières pour qu'il existe des alternatives
  let n = 0;
  const meals = w.meals.map((m) => (P.isLegume(m, w.config) && (n += 1) > 8
    ? { ...m, lines: m.lines.map((l) => (l.food?.type === w.config.planner.rules.legumeType ? { ...l, food: { ...l.food, type: w.config.foodTypes.find((t) => t !== w.config.planner.rules.legumeType) } } : l)) }
    : m));
  const ctx = plannerCtx(w, FICTIVE, { meals });
  const plan = P.generateWeek(ctx, { seed: 4 });
  const isLeg = (id) => P.isLegume(ctx.mealIdx.get(id), w.config);
  // retire les légumineuses d'un jour (repas remplacés par des repas sans légumineuse du même créneau) ; faux si impossible
  const strip = (copy, i) => {
    const accepted = P.contextsFor(w.config, P.dayTypeOf(w.config, copy.days[i].dayType));
    copy.days[i].meals = copy.days[i].meals.map(([slot, id]) => {
      if (!isLeg(id)) return [slot, id];
      const swap = ctx.meals.find((m) => m.category === slot && !m.cheat && !P.isLegume(m, w.config) && m.contexts.some((c) => accepted.includes(c)));
      return swap ? [slot, swap.id] : [slot, id];
    });
    return !copy.days[i].meals.some(([, id]) => isLeg(id));
  };
  const withLegume = plan.days.map((d, i) => i).filter((i) => plan.days[i].dayType !== 'cheat' && plan.days[i].meals.some(([, id]) => isLeg(id)));
  let done = 0;
  for (const target of withLegume) {
    // la semaine de départ n'a que `min - 2` repas à légumineuses hors du jour tiré : le jour tiré doit en recevoir une, seul
    const thin = JSON.parse(JSON.stringify(plan));
    if (!strip(thin, target)) continue;
    for (const j of withLegume.filter((x) => x !== target)) if (P.viewPlan(ctx, thin).week.legumes.count > min - 2) strip(thin, j);
    if (P.viewPlan(ctx, thin).week.legumes.count !== min - 2) continue;
    const next = P.regenerateDay(ctx, thin, target, { seed: 12 });
    assert.deepEqual(next.days.filter((_, j) => j !== target), thin.days.filter((_, j) => j !== target), `jour ${target} : les autres jours ne bougent pas`);
    assert.ok(next.days[target].meals.some(([, id]) => isLeg(id)), `jour ${target} : le jour regénéré contient directement une légumineuse`);
    done += 1;
  }
  assert.ok(done > 0, 'au moins un cas de test construit');
});

test('toute combinaison de types de journée donne un planning lisible : règles tenues ou avertissement, jamais d\'exception', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const types = w.config.dayTypes.map((t) => t.id);
  let seed = 1;
  for (let n = 0; n < 40; n += 1) {
    const dayTypes = Array.from({ length: 7 }, () => types[(seed = (seed * 1103515245 + 12345) >>> 0) % types.length]);
    const plan = P.generateWeek(ctx, { seed: n + 1, dayTypes });
    const view = P.viewPlan(ctx, plan);
    assert.deepEqual(plan.days.map((d) => d.dayType), dayTypes);
    for (const wn of view.warnings) assert.ok(['repeat-cap', 'variety', 'context', 'empty-slot', 'legume', 'salmon', 'kcal-gap', 'floor'].includes(wn.code), `${dayTypes} : ${wn.code}`);
    // les règles qui ne se relâchent jamais
    const all = view.days.flatMap((d) => d.items.map((it) => it.meal));
    assert.ok(all.filter((m) => P.isOffal(m, w.config)).length <= 1, 'abats');
    for (const d of view.days) for (const it of d.items) if (P.hasMilkCocoa(it.meal, w.config)) assert.ok(['moyenne', 'longue'].includes(d.dayType.outing));
  }
});
