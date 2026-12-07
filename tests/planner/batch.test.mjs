// tests/planner/batch.test.mjs : plats à manger en plusieurs fois au tirage et à l'édition du planning (paquets de parts, régénération, échanges, reprise).
// Repas fictifs uniquement : des clones de dîners du recueil avec `batchParts` de 2, 3 ou 6 ; les vrais plats en plusieurs fois du recueil (quiches) sont retirés du contexte de ces tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as P from '../../src/planner.js';
import { resolveMeal } from '../../src/calc.js';
import { mealInSeason } from '../../src/season.js';
import { baseFilter, emptyState, poolFor } from '../../src/planner/pool.js';
import { dayComplete, packDay, planBatches } from '../../src/planner/batch.js';
import { completeCheatDay } from '../../src/planner/cheat-day.js';
import { FICTIVE, plannerCtx, referenceWorld, uniformDays, world } from '../helpers.mjs';

const clone = (x) => structuredClone(x);
const SLOT = 'Dîner';
const SMALL = 'din-poulet-courgette-champignons'; // 671 kcal : refusé les jours longs (bigMealMinKcal)
const SALMON = 'din-saumon-poireau-pommes-de-terre';
const KCAL = [400, 700, 1000, 1400]; // calories actives des quatre profils fictifs
const week = (active) => uniformDays({ active, cheat: false });
const codes = (view) => view.warnings.map((x) => x.code);

/** Repas fictif tiré d'un repas du recueil, avec les champs de `extra`. */
const fictive = (w, id, extra, from) => resolveMeal({ ...clone(w.mealIdx.get(from).def), id, name: `Plat fictif ${id}`, ...extra, origin: 'recueil' }, w.ctx);
/** Dîners ordinaires du recueil, du plus copieux au plus léger. */
const dinnersOf = (w) => w.meals.filter((m) => m.category === SLOT && !m.cheat && !m.batchParts && !P.isSalmon(m, w.config) && !P.isOffal(m, w.config)).sort((a, b) => b.totals.kcal - a.totals.kcal);
/** Configuration du planificateur modifiée par `patch(planner)`. */
const withPlanner = (w, patch) => ({ ...w, config: { ...w.config, planner: { ...w.config.planner, ...patch(w.config.planner) } } });
const withBatch = (w, batch) => withPlanner(w, (p) => ({ batch: { ...p.batch, ...batch } }));

/** Contexte (profil fictif) du recueil et de repas fictifs `extra` : [id, batchParts, repas d'origine]. */
async function setup({ batch = {}, extra = [], keep = () => true, planner = (p) => p } = {}) {
  const w = withPlanner(withBatch(await world(), batch), planner);
  const big = dinnersOf(w);
  const fics = extra.map(([id, parts, from], k) => fictive(w, id, parts ? { batchParts: parts } : {}, from ?? big[k].id));
  const ctx = plannerCtx(w, FICTIVE, { meals: [...w.meals.filter((m) => !m.batchParts && keep(m)), ...fics] });
  return { w, ctx, fics };
}
/** Parts d'un planning : { identifiant du plat en plusieurs fois: [{ day, slot }] }, jours de cheat meal compris. */
function partsIn(ctx, plan) {
  const out = {};
  plan.days.forEach((d, day) => { for (const [slot, id] of d.meals) if (ctx.mealIdx.get(id)?.batchParts > 0) (out[id] ??= []).push({ day, slot }); });
  return out;
}
const countOf = (plan, id) => plan.days.reduce((n, d) => n + d.meals.filter(([, m]) => m === id).length, 0);

test('I2 : 500 semaines, un plat en parts apparaît 0 ou batchParts fois, sur des jours ordinaires distincts, au même créneau', async () => {
  const { ctx } = await setup({ batch: { weekChance: 1, maxPerWeek: 2 }, extra: [['fic-2', 2], ['fic-3', 3], ['fic-6', 6]] });
  const seen = new Set();
  let weeks = 0;
  for (const active of KCAL) {
    for (let seed = 1; seed <= 125; seed += 1) {
      const plan = P.generateWeek(ctx, { seed, days: week(active) });
      weeks += 1;
      const packs = partsIn(ctx, plan);
      for (const [id, list] of Object.entries(packs)) {
        const n = ctx.mealIdx.get(id).batchParts;
        assert.equal(list.length, n, `${id}, graine ${seed}, ${active} kcal`);
        assert.equal(new Set(list.map((x) => x.day)).size, n, 'jours distincts');
        assert.equal(new Set(list.map((x) => x.slot)).size, 1, 'même créneau');
        assert.equal(list[0].slot, SLOT);
        assert.ok(list.every((x) => !plan.days[x.day].cheat));
        seen.add(id);
      }
      assert.ok(!codes(P.viewPlan(ctx, plan)).includes('batch'), 'aucun avertissement batch sur un planning généré');
    }
  }
  assert.equal(weeks, 500);
  assert.deepEqual([...seen].sort(), ['fic-2', 'fic-3', 'fic-6'], 'chaque plat est tiré au moins une fois sur les 500 semaines');
});

test('maxPerWeek: 0 : aucun plat en plusieurs fois ; weekChance: 0 : aucun paquet ; weekChance: 1 avec un candidat : un paquet chaque semaine', async () => {
  const none = await setup({ batch: { weekChance: 1, maxPerWeek: 0 }, extra: [['fic-3', 3]] });
  const never = await setup({ batch: { weekChance: 0, maxPerWeek: 3 }, extra: [['fic-3', 3]] });
  const always = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-3', 3]] });
  for (let seed = 1; seed <= 40; seed += 1) {
    const days = week(KCAL[seed % 4]);
    assert.deepEqual(partsIn(none.ctx, P.generateWeek(none.ctx, { seed, days })), {}, `maxPerWeek: 0, graine ${seed}`);
    assert.deepEqual(partsIn(never.ctx, P.generateWeek(never.ctx, { seed, days })), {}, `weekChance: 0, graine ${seed}`);
    assert.equal(countOf(P.generateWeek(always.ctx, { seed, days }), 'fic-3'), 3, `weekChance: 1, graine ${seed}`);
  }
});

test('planBatches : exactement batchParts jours ordinaires, distincts (un jour sans calories actives en est un) ; deux paquets de deux plats différents, sans jour commun', async () => {
  const { ctx } = await setup({ batch: { weekChance: 1, maxPerWeek: 2 }, extra: [['fic-2', 2], ['fic-3', 3]] });
  const days = [{ active: 400, cheat: false }, { active: 400, cheat: true }, { active: 0, cheat: false }, ...Array(4).fill({ active: 700, cheat: false })];
  const plan = P.generateWeek({ ...ctx, config: { ...ctx.config, planner: { ...ctx.config.planner, batch: { weekChance: 0, maxPerWeek: 0 } } } }, { seed: 4, days });
  for (let s = 1; s <= 30; s += 1) {
    const pinned = planBatches(ctx, plan, P.mulberry32(s));
    const byMeal = {};
    for (const [i, slots] of Object.entries(pinned)) {
      assert.ok(packDay(plan.days[i]), 'jour ordinaire');
      for (const [slot, id] of Object.entries(slots)) { assert.equal(slot, SLOT); (byMeal[id] ??= []).push(i); }
    }
    for (const [id, list] of Object.entries(byMeal)) assert.equal(list.length, ctx.mealIdx.get(id).batchParts);
    assert.equal(Object.values(pinned).length, Object.keys(pinned).length);
    assert.deepEqual(planBatches(ctx, plan, P.mulberry32(s)), pinned, 'même générateur : mêmes paquets');
  }
});

test('2 jours ordinaires (5 en cheat meal) avec batchParts: 3, ou 5 avec batchParts: 6 : pas de paquet, pas d\'erreur', async () => {
  const { ctx } = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-3', 3]] });
  const six = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-6', 6]] });
  const cheat = { active: 400, cheat: true };
  const on = { active: 400, cheat: false };
  for (let seed = 1; seed <= 10; seed += 1) {
    assert.deepEqual(partsIn(ctx, P.generateWeek(ctx, { seed, days: [on, on, cheat, cheat, cheat, cheat, cheat] })), {}, '2 jours ordinaires pour 3 parts');
    assert.deepEqual(partsIn(six.ctx, P.generateWeek(six.ctx, { seed, days: [on, on, on, on, on, cheat, cheat] })), {}, '5 jours ordinaires pour 6 parts');
  }
  assert.equal(countOf(P.generateWeek(six.ctx, { seed: 1, days: [on, on, on, on, on, on, cheat] }), 'fic-6'), 6, 'témoin : 6 jours ordinaires, un paquet');
  const rest = { active: 0, cheat: false };
  assert.equal(countOf(P.generateWeek(ctx, { seed: 2, days: [rest, rest, rest, cheat, cheat, cheat, cheat] }), 'fic-3'), 3, 'sans calories actives : jours ordinaires, donc éligibles (le Dîner existe)');
});

test('un plat au saumon en 3 parts avec maxSalmonMeals: 2 n\'est jamais tiré ; avec 3, il l\'est', async () => {
  const capped = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-s', 3, SALMON]], planner: (p) => ({ rules: { ...p.rules, maxSalmonMeals: 2 } }) });
  const open = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-s', 3, SALMON]], planner: (p) => ({ rules: { ...p.rules, maxSalmonMeals: 3 } }) });
  let drawn = 0;
  for (let seed = 1; seed <= 30; seed += 1) {
    const days = week(KCAL[seed % 2]);
    assert.equal(countOf(P.generateWeek(capped.ctx, { seed, days }), 'fic-s'), 0, `plafond 2, graine ${seed}`);
    const plan = P.generateWeek(open.ctx, { seed, days });
    const n = countOf(plan, 'fic-s');
    assert.ok(n === 0 || n === 3);
    if (n === 3) { drawn += 1; assert.ok(!codes(P.viewPlan(open.ctx, plan)).includes('salmon'), 'trois parts : au plafond, pas au-delà'); }
  }
  assert.ok(drawn > 0, 'témoin : avec un plafond de 3, le plat est tiré');
});

test('un plat hors saison au mois du planning n\'est jamais tiré ; un plat refusé un jour long n\'y est pas posé, et le paquet est refusé s\'il manque des jours', async () => {
  // Hors saison : un dîner absent en janvier, présent en juillet.
  const w0 = await world();
  const out = dinnersOf(w0).find((m) => !mealInSeason(m, 1) && mealInSeason(m, 7));
  assert.ok(out, 'un dîner de saison estivale existe dans le recueil');
  const { ctx } = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-saison', 3, out.id]] });
  for (let seed = 1; seed <= 10; seed += 1) {
    assert.equal(countOf(P.generateWeek({ ...ctx, month: 1 }, { seed, days: week(400) }), 'fic-saison'), 0, 'janvier : hors saison');
    assert.equal(countOf(P.generateWeek({ ...ctx, month: 7 }, { seed, days: week(400) }), 'fic-saison'), 3, 'juillet : de saison');
  }
  // Un jour long exige un dîner d'au moins bigMealMinKcal : un plat plus léger n'y est jamais posé.
  const light = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-leger', 3, SMALL], ['fic-leger6', 6, SMALL]] });
  const long = { active: 1500, cheat: false };
  const short = { active: 400, cheat: false };
  assert.ok(light.ctx.mealIdx.get('fic-leger').totals.kcal < light.ctx.config.planner.activity.bigMealMinKcal);
  const days = [long, long, short, short, short, short, short];
  for (let seed = 1; seed <= 20; seed += 1) {
    const plan = P.generateWeek({ ...light.ctx, meals: light.ctx.meals.filter((m) => m.id !== 'fic-leger6') }, { seed, days });
    const parts = partsIn(light.ctx, plan)['fic-leger'] ?? [];
    assert.ok(parts.length === 0 || parts.length === 3);
    assert.ok(parts.every((x) => x.day > 1), `graine ${seed} : jamais posé sur un jour long`);
  }
  // Six parts pour cinq jours qui l'admettent : refusé en entier (pas de paquet de 5).
  for (let seed = 1; seed <= 10; seed += 1) {
    const plan = P.generateWeek({ ...light.ctx, meals: light.ctx.meals.filter((m) => m.id !== 'fic-leger') }, { seed, days });
    assert.deepEqual(partsIn(light.ctx, plan), {}, 'cinq jours admis pour six parts');
  }
});

test('un plat en plusieurs fois d\'un créneau optionnel (Collation) est posé en entier, jamais omis', async () => {
  const w0 = await world();
  const snack = w0.meals.find((m) => m.category === 'Collation' && !m.cheat);
  const { ctx } = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-col', 2, snack.id]] });
  for (let seed = 1; seed <= 20; seed += 1) {
    const plan = P.generateWeek(ctx, { seed, days: week(KCAL[seed % 4]) });
    const list = partsIn(ctx, plan)['fic-col'] ?? [];
    assert.equal(list.length, 2, `graine ${seed}`);
    assert.ok(list.every((x) => x.slot === 'Collation'));
  }
});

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

/** Empreinte (sha256, 16 premiers caractères) de `generateWeek` sur 150 graines, recueil de référence, profil fictif, semaine type : relevée avant que le tirage pose des paquets de parts. */
const REFERENCE_DIGEST = '2ff9cc51e9e6a907';

/** Empreinte d'une série de semaines. */
const digest = (plans) => createHash('sha256').update(JSON.stringify(plans)).digest('hex').slice(0, 16);

test('plats ordinaires, 150 semaines : mêmes plannings qu\'avant les paquets de parts, avec maxPerWeek: 0 comme par défaut (recueil de référence)', async () => {
  const w = await referenceWorld();
  const run = (world) => digest(Array.from({ length: 150 }, (_, i) => P.generateWeek(plannerCtx(world), { seed: i + 1 })));
  const off = run(withBatch(w, { maxPerWeek: 0 }));
  assert.equal(off, run(w), 'sans plat en plusieurs fois au recueil, le réglage par défaut ne change rien');
  assert.equal(off, REFERENCE_DIGEST, 'empreinte relevée avant que le tirage pose des paquets de parts');
});

test('planBatches ne consomme que son propre générateur : la graine du jour ne change pas', async () => {
  const { ctx } = await setup({ batch: { weekChance: 1, maxPerWeek: 1 }, extra: [['fic-2', 2]] });
  const plan = P.generateWeek(ctx, { seed: 9, days: week(400) });
  const alone = P.generateWeek({ ...ctx, meals: ctx.meals.filter((m) => m.id !== 'fic-2') }, { seed: 9, days: week(400) });
  assert.deepEqual(plan.days.map((d) => d.seed), alone.days.map((d) => d.seed));
  assert.deepEqual(plan.days.map((d) => d.label), alone.days.map((d) => d.label));
});
