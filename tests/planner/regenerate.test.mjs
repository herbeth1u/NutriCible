import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { DAYS, FICTIVE, near, plannerCtx, rulesWarnings, world } from '../helpers.mjs';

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
      assert.deepEqual([next.days[i].active, next.days[i].cheat], [plan.days[i].active, plan.days[i].cheat]);
      assert.deepEqual(rulesWarnings(P.viewPlan(ctx, next)), [], `graine ${seed}, jour ${i}`);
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
    // un repas au saumon peut revenir : on le remplace partout ailleurs par un repas du même créneau
    plan.days.forEach((d, i) => {
      if (i === first) return;
      d.meals = d.meals.map(([slot, id]) => {
        if (!sal(id)) return [slot, id];
        const other = ctx.meals.find((m) => m.category === slot && !m.cheat && !P.isSalmon(m, w.config));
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

test('setDayActive : le jour change de calories actives et est regénéré, les autres gardent leurs repas, les budgets se rééquilibrent', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const plan = P.generateWeek(ctx, { seed: 21 });
  const next = P.setDayActive(ctx, plan, 6, 1125, { seed: 5 });
  assert.equal(next.days[6].active, 1125);
  assert.equal(next.days[6].cheat, false);
  assert.deepEqual(next.days.slice(0, 6), plan.days.slice(0, 6));
  const view = P.viewPlan(ctx, next);
  assert.deepEqual(rulesWarnings(view), []);
  const day = { active: 1125, cheat: false };
  for (const s of P.slotsFor(ctx, day).filter((x) => !P.optionalSlots(ctx, day).includes(x))) assert.ok(view.days[6].items.some((it) => it.slot === s), `« ${s} » obligatoire`);
  near(assert, view.week.budgetTotal, view.week.expenditure + view.week.unrepaid, 1e-6);
  const before = P.viewPlan(ctx, plan);
  near(assert, view.days[6].expenditure - before.days[6].expenditure, 1125, 1e-6);
  // la veille d'une sortie de 1 500 kcal actives reçoit un bonus ; sans la sortie, le bonus (et le budget de la veille) disparaît
  const noOuting = P.viewPlan(ctx, P.setDayActive(ctx, plan, 5, 0, { seed: 5 }));
  assert.ok(before.days[4].bonus > 0 && noOuting.days[4].bonus === 0, 'le bonus de la veille suit la sortie');
  assert.notEqual(noOuting.days[4].budget, before.days[4].budget, 'le budget d\'un autre jour se rééquilibre');
  assert.equal(P.setDayActive(ctx, plan, 6, plan.days[6].active, { seed: 5 }), plan, 'mêmes calories actives : rien ne change');
  assert.equal(P.setDayActive(ctx, plan, 6, 'x'), plan);
  assert.equal(P.setDayActive(ctx, plan, 9, 500), plan, 'jour inexistant');
});

test('setDayCheat : un jour devient cheat meal (bloc de 3 000 kcal) puis redevient un jour ordinaire', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const plan = P.generateWeek(ctx, { seed: 30 });
  const two = P.setDayCheat(ctx, plan, 0, true, { seed: 1 });
  let view = P.viewPlan(ctx, two);
  assert.equal(view.days.filter((d) => d.cheat).length, 2);
  assert.equal(view.days[0].items.length, 1);
  assert.notEqual(view.days[0].items[0].id, view.days[2].items[0].id, 'les deux cheat meals sont différents (aucune répétition)');
  assert.deepEqual(rulesWarnings(view), []);
  near(assert, view.week.budgetTotal, view.week.expenditure + view.week.unrepaid, 1e-6);
  assert.ok(view.week.surplus > P.viewPlan(ctx, plan).week.surplus, 'un second cheat meal augmente le surplus à rembourser');
  const back = P.setDayCheat(ctx, two, 2, false, { seed: 2 });
  view = P.viewPlan(ctx, back);
  assert.equal(view.days.filter((d) => d.cheat).length, 1);
  assert.deepEqual(rulesWarnings(view), []);
  assert.equal(P.setDayCheat(ctx, plan, 2, true), plan, 'déjà un cheat meal : rien ne change');
});

test('setDayActive et setDayCheat : jamais d\'autre jour modifié ; vers un jour ordinaire le minimum de légumineuses est tenu, vers un cheat meal seul l\'avertissement signale un manque', async () => {
  const w = await world();
  const min = w.config.planner.rules.minLegumeMeals;
  for (const profile of [FICTIVE, null]) {
    const ctx = plannerCtx(w, profile);
    for (const seed of SEEDS.slice(0, 15)) {
      const plan = P.generateWeek(ctx, { seed });
      for (let i = 0; i < plan.days.length; i += 1) {
        const others = (p) => p.days.filter((_, j) => j !== i);
        if (!plan.days[i].cheat) {
          const cheat = P.setDayCheat(ctx, plan, i, true, { seed });
          const view = P.viewPlan(ctx, cheat);
          assert.deepEqual(others(cheat), others(plan), `graine ${seed}, jour ${i} → cheat : les autres jours ne bougent pas`);
          const count = legumes(view, w.config).meals;
          assert.equal(codes(view).includes('legume'), count < min, `graine ${seed}, jour ${i} → cheat : avertissement si et seulement si sous le minimum`);
        }
        const longue = P.setDayActive(ctx, plan, i, 1500, { seed: seed + 1 });
        if (longue === plan) continue;
        assert.deepEqual(others(longue), others(plan), `graine ${seed}, jour ${i} → 1 500 kcal actives : les autres jours ne bougent pas`);
        assert.ok(legumes(P.viewPlan(ctx, longue), w.config).meals >= min, `graine ${seed}, jour ${i} → 1 500 kcal actives`);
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
    copy.days[i].meals = copy.days[i].meals.map(([slot, id]) => {
      if (!isLeg(id)) return [slot, id];
      const swap = ctx.meals.find((m) => m.category === slot && !m.cheat && !P.isLegume(m, w.config));
      return swap ? [slot, swap.id] : [slot, id];
    });
    return !copy.days[i].meals.some(([, id]) => isLeg(id));
  };
  const withLegume = plan.days.map((d, i) => i).filter((i) => !plan.days[i].cheat && plan.days[i].meals.some(([, id]) => isLeg(id)));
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

test('toute combinaison de jours { active, cheat } donne un planning lisible : règles tenues ou avertissement, jamais d\'exception', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const choices = [DAYS.repos, DAYS.courte, DAYS.moyenne, DAYS.longue, DAYS.cheat, { active: 749, cheat: false }, { active: 750, cheat: false }, { active: 2800, cheat: false }, { active: 2800, cheat: true }];
  let seed = 1;
  for (let n = 0; n < 40; n += 1) {
    const days = Array.from({ length: 7 }, () => choices[(seed = (seed * 1103515245 + 12345) >>> 0) % choices.length]);
    const plan = P.generateWeek(ctx, { seed: n + 1, days });
    const view = P.viewPlan(ctx, plan);
    assert.deepEqual(plan.days.map((d) => [d.active, d.cheat]), days.map((d) => [d.active, d.cheat]));
    for (const wn of view.warnings) assert.ok(['repeat-cap', 'variety', 'empty-slot', 'legume', 'salmon', 'kcal-gap', 'macro-week', 'bonus', 'bonus-take', 'unrepaid'].includes(wn.code), `${JSON.stringify(days)} : ${wn.code}`);
    // les règles qui ne se relâchent jamais
    const all = view.days.flatMap((d) => d.items.map((it) => it.meal));
    assert.ok(all.filter((m) => P.isOffal(m, w.config)).length <= 1, 'abats');
    for (const d of view.days) for (const it of d.items) if (P.hasMilkCocoa(it.meal, w.config)) assert.ok(P.milkCocoaAllowed(ctx, d), `${d.label} : lait + cacao seulement dès milkCocoa.fromActive kcal actives`);
  }
});
