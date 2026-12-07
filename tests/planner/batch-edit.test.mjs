// tests/planner/batch-edit.test.mjs : plats en plusieurs fois à l'édition du planning (régénération, changement de jour, échanges, cheat meal, retouche des quantités, reprise).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { baseFilter, emptyState, poolFor } from '../../src/planner/pool.js';
import { dayComplete } from '../../src/planner/batch.js';
import { completeCheatDay } from '../../src/planner/cheat-day.js';
import { clone, SLOT, SMALL, KCAL, week, codes, setup, partsIn, countOf } from './batch-helpers.mjs';

test('regenerateDay : la part d\'un jour est conservée, seuls les autres créneaux changent', async () => {
  const { ctx } = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-3', 3]] });
  for (let seed = 1; seed <= 12; seed += 1) {
    const plan = P.generateWeek(ctx, { seed, days: week(KCAL[seed % 4]) });
    const [{ day: i, slot }] = partsIn(ctx, plan)['fic-3'] ?? [{}];
    if (i === undefined) continue;
    for (const k of [1, 2, 3]) {
      const next = P.regenerateDay(ctx, plan, i, { seed: seed * 100 + k });
      assert.ok(next.days[i].meals.some(([s, id]) => s === slot && id === 'fic-3'), `graine ${seed}, tirage ${k}`);
      assert.equal(countOf(next, 'fic-3'), 3);
      assert.deepEqual(next.days.filter((_, j) => j !== i), plan.days.filter((_, j) => j !== i));
      assert.ok(!codes(P.viewPlan(ctx, next)).includes('batch'));
    }
  }
});

test('setDayActive : la part reste tant que son créneau existe (calories actives à 0 comprises) ; setDayCheat la retire sans recréer de paquet (audit « 2 parts sur 3 »)', async () => {
  const { ctx } = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-3', 3]] });
  const plan = P.generateWeek(ctx, { seed: 5, days: week(700) });
  const [{ day: i }] = partsIn(ctx, plan)['fic-3'];
  const batchTexts = (p) => P.viewPlan(ctx, p).warnings.filter((x) => x.code === 'batch').map((x) => x.text);
  for (const active of [0, 650, 800, 1100]) {
    assert.ok(P.slotsFor(ctx, { active, cheat: false }).includes(SLOT), `${active} kcal : le créneau existe`);
    const next = P.setDayActive(ctx, plan, i, active, { seed: 7 });
    assert.equal(next.days[i].active, active);
    assert.equal(countOf(next, 'fic-3'), 3, `${active} kcal : part gardée`);
    assert.deepEqual(batchTexts(next), []);
  }
  const cheat = P.setDayCheat(ctx, plan, i, true, { seed: 7 });
  assert.equal(countOf(cheat, 'fic-3'), 2);
  assert.deepEqual(batchTexts(cheat), ['« Plat fictif fic-3 » : 2 parts sur 3.']);
  assert.ok(!cheat.days[i].meals.some(([, id]) => id === 'fic-3'));
});

test('swapCandidates : un plat en plusieurs fois n\'est proposé que pour compléter un paquet (1 ≤ parts < batchParts)', async () => {
  const { ctx } = await setup({ batch: { weekChance: 0, maxPerWeek: 0 }, extra: [['fic-3', 3]] });
  const plan = P.generateWeek(ctx, { seed: 8, days: week(400) });
  const dinner = (p, d) => p.days[d].meals.findIndex(([slot]) => slot === SLOT);
  const put = (days) => { const p = clone(plan); for (const d of days) p.days[d].meals[dinner(p, d)][1] = 'fic-3'; return p; };
  const offered = (p, d) => P.swapCandidates(ctx, p, d, dinner(p, d)).some((m) => m.id === 'fic-3');
  assert.equal(offered(plan, 6), false, '0 part : un paquet ne se commence pas à l\'échange');
  assert.equal(offered(put([0]), 6), true, '1 part sur 3');
  assert.equal(offered(put([0, 1]), 6), true, '2 parts sur 3');
  assert.equal(offered(put([0, 1, 2]), 6), false, '3 parts sur 3');
    assert.equal(P.swapCandidates(ctx, put([0, 1]), 1, dinner(put([0, 1]), 1)).some((m) => m.id === 'fic-3'), false, 'le repas remplacé lui-même n\'est jamais proposé');
  const full = put([0, 1, 2]);
  assert.equal(P.swapCandidates(ctx, full, 0, dinner(full, 0)).some((m) => m.id === 'fic-3'), false);
  // Remplacer une part par un autre repas : permis, l'audit signale le paquet.
  const swapped = P.replacePlanMealAt(full, 2, dinner(full, 2), SMALL);
  assert.deepEqual(P.viewPlan(ctx, swapped).warnings.filter((x) => x.code === 'batch').map((x) => x.text), ['« Plat fictif fic-3 » : 2 parts sur 3.']);
});

test('un plat en plusieurs fois n\'est jamais candidat d\'un tirage ordinaire ni de completeCheatDay', async () => {
  const { ctx } = await setup({ batch: { weekChance: 0, maxPerWeek: 0 }, extra: [['fic-3', 3]] });
  const plan = P.generateWeek(ctx, { seed: 3, days: week(400) });
  assert.ok(!poolFor(ctx, plan.days[0], SLOT, baseFilter(ctx, emptyState(ctx, plan))).some((m) => m.id === 'fic-3'), 'baseFilter par défaut');
  assert.ok(poolFor(ctx, plan.days[0], SLOT, baseFilter(ctx, emptyState(ctx, plan), { allowBatch: true })).some((m) => m.id === 'fic-3'), 'avec allowBatch');
  // Tous les dîners ordinaires sont des plats en plusieurs fois : le complément d'un jour de cheat meal n'en pose aucun.
  const all = await setup({ batch: { weekChance: 1, maxPerWeek: 2 }, extra: [['fic-3', 3]], keep: (m) => !(m.category === SLOT && !m.cheat) });
  const cheatDays = [{ active: 1500, cheat: true }, { active: 1500, cheat: true }, ...Array(5).fill({ active: 400, cheat: false })];
  let completed = 0;
  for (let seed = 1; seed <= 12; seed += 1) {
    const p = P.generateWeek(all.ctx, { seed, days: cheatDays });
    for (const d of p.days.filter((x) => x.cheat)) {
      completed += d.meals.length > 1 ? 1 : 0;
      assert.ok(!d.meals.some(([, id]) => id === 'fic-3'), 'jamais sur un jour de cheat meal');
      assert.ok(!d.meals.some(([slot]) => slot === SLOT), 'aucun dîner de complément : les seuls dîners sont des plats en parts');
    }
    const q = clone(p);
    q.days.forEach((_, i) => { if (q.days[i].cheat) { q.days[i].meals = q.days[i].meals.filter(([slot]) => slot === 'Repas plaisir'); completeCheatDay(all.ctx, q, i); } });
    assert.deepEqual(q.days.filter((d) => d.cheat).flatMap((d) => d.meals).filter(([, id]) => id === 'fic-3'), []);
  }
  assert.ok(completed > 0, 'témoin : des jours de cheat meal ont bien été complétés');
});

test('un jour de 1 400 kcal avec une part (dîner copieux) reste dans sa cible après la retouche des quantités', async () => {
  const { ctx } = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-3', 3]] });
  const gap = ctx.config.planner.gapWarning;
  let checked = 0;
  for (let seed = 1; seed <= 15; seed += 1) {
    const plan = P.generateWeek(ctx, { seed, days: week(1400) });
    const view = P.viewPlan(ctx, plan);
    for (const { day } of partsIn(ctx, plan)['fic-3'] ?? []) {
      const d = view.days[day];
      assert.ok(d.budget > 0);
      assert.ok(Math.abs(d.delta) <= gap * d.budget, `graine ${seed}, jour ${day} : écart ${d.delta} kcal pour ${d.budget}`);
      assert.ok(!view.warnings.some((x) => x.code === 'kcal-gap' && x.day === d.label));
      checked += 1;
    }
  }
  assert.ok(checked >= 30, 'au moins dix paquets contrôlés');
});

test('un jour imposé qui ne peut pas être rempli : cinq nouveaux tirages de paquets, puis la semaine sans paquet, sans exception', async () => {
  const noLunch = (m) => m.category !== 'Déjeuner';
  const { ctx } = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-3', 3]], keep: noLunch });
  let reads = 0;
  const counted = { ...ctx, config: { ...ctx.config, planner: { ...ctx.config.planner } } };
  const batch = ctx.config.planner.batch;
  Object.defineProperty(counted.config.planner, 'batch', { get() { reads += 1; return batch; }, enumerable: true });
  for (let seed = 1; seed <= 6; seed += 1) {
    reads = 0;
    const plan = P.generateWeek(counted, { seed, days: week(400) });
    assert.equal(reads, 5, 'planBatches est appelé cinq fois, puis plus');
    assert.deepEqual(partsIn(ctx, plan), {}, 'semaine sans paquet');
    assert.ok(plan.days.every((d) => d.meals.length > 0));
    assert.ok(!dayComplete(ctx, plan.days[0]), 'témoin : sans déjeuner au recueil, le jour n\'a de toute façon pas tous ses créneaux');
  }
  // Témoin : avec des déjeuners, un seul passage.
  const full = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-3', 3]] });
  let once = 0;
  const probe = { ...full.ctx, config: { ...full.ctx.config, planner: { ...full.ctx.config.planner } } };
  const fb = full.ctx.config.planner.batch;
  Object.defineProperty(probe.config.planner, 'batch', { get() { once += 1; return fb; }, enumerable: true });
  const plan = P.generateWeek(probe, { seed: 1, days: week(400) });
  assert.equal(once, 1);
  assert.equal(countOf(plan, 'fic-3'), 3);
});
