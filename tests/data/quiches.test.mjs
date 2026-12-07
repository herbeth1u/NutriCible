// tests/data/quiches.test.mjs : les dix quiches au poulet du recueil (plat à manger en 3 fois) : données, calculs, saison, tirage, retouches, liste de courses, export.
// Données réelles du recueil ; profils fictifs uniquement.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { shoppingList } from '../../src/planner/shopping.js';
import { CSV_COLUMNS, buildCsv } from '../../src/notion-export.js';
import { mealInSeason } from '../../src/season.js';
import { FICTIVE, FICTIVE_F, FICTIVE_LEGER, FICTIVE_LOURD, plannerCtx, uniformDays, world } from '../helpers.mjs';

const LEGUMES = ['brocoli', 'poireau', 'champignons', 'courgette', 'chou-fleur'];
const IDS = LEGUMES.flatMap((l) => [`din-quiche-poulet-${l}`, `din-quiche-poulet-${l}-cancoillotte`]);
const isQuiche = (id) => id?.startsWith('din-quiche-poulet-');
/** kcal par part et densité attendues (recalculées avec la fonction de calcul unique, à ±3 %). */
const TABLE = {
  'din-quiche-poulet-brocoli': [551, 'Modéré'], 'din-quiche-poulet-brocoli-cancoillotte': [598, 'Modéré'],
  'din-quiche-poulet-poireau': [544, 'Léger'], 'din-quiche-poulet-poireau-cancoillotte': [592, 'Modéré'],
  'din-quiche-poulet-champignons': [537, 'Léger'], 'din-quiche-poulet-champignons-cancoillotte': [585, 'Modéré'],
  'din-quiche-poulet-courgette': [527, 'Léger'], 'din-quiche-poulet-courgette-cancoillotte': [575, 'Modéré'],
  'din-quiche-poulet-chou-fleur': [538, 'Léger'], 'din-quiche-poulet-chou-fleur-cancoillotte': [585, 'Modéré'],
};
/** Quantités d'une part (g ou ml) : un tiers de la recette entière. */
const PART = { 'filet-poulet': 100, oeufs: 55, 'lait-demi-ecreme': 50, 'fromage-blanc-0': 33.3, 'huile-olive': 6.7, 'i-farine-t150': 66.7 };
const LEG_QTY = 116.7;
const qty = (meal, id) => meal.lines.find((l) => l.id === id)?.qty;

/** Le recueil réel avec des paquets à chaque semaine (`weekChance: 1`) ou la configuration d'origine ; `tune: false` désactive la retouche. */
async function setup({ weekChance = null, tune = true, month = null } = {}) {
  const w = await world();
  const planner = { ...w.config.planner, tune: { ...w.config.planner.tune, enabled: tune } };
  if (weekChance !== null) planner.batch = { ...planner.batch, weekChance, maxPerWeek: 1 };
  const w2 = { ...w, config: { ...w.config, planner } };
  return { w: w2, ctx: { ...plannerCtx(w2, FICTIVE), month } };
}
const week = (active) => uniformDays({ active, cheat: false });
/** Parts de quiche d'un planning : { identifiant: [{ day, slot }] }. */
function partsIn(plan) {
  const out = {};
  plan.days.forEach((d, day) => { for (const [slot, id] of d.meals) if (isQuiche(id)) (out[id] ??= []).push({ day, slot }); });
  return out;
}

test('dix quiches : plat en 3 parts, dîner, quantités d\'une part à un tiers de la recette entière décrite dans prep', async () => {
  const { w } = await setup();
  assert.deepEqual(w.meals.filter((m) => isQuiche(m.id)).map((m) => m.id).sort(), [...IDS].sort());
  for (const id of IDS) {
    const m = w.mealIdx.get(id);
    const avec = id.endsWith('-cancoillotte');
    const legume = LEGUMES.find((l) => id.startsWith(`din-quiche-poulet-${l}`));
    assert.equal(m.batchParts, 3, id);
    assert.equal(m.category, 'Dîner', id);
    assert.equal(m.time, 60, id);
    assert.ok(m.prep.length > 0 && m.variant.length > 0, id);
    assert.ok(!m.name.includes(','), `${id} : pas de virgule dans le nom`);
    for (const [food, g] of Object.entries(PART)) assert.equal(qty(m, food), g, `${id} : ${food}`);
    assert.equal(qty(m, legume), LEG_QTY, `${id} : ${legume}`);
    assert.equal(qty(m, 'cancoillotte'), avec ? 30 : undefined, `${id} : cancoillotte`);
    assert.equal(m.lines.length, avec ? 8 : 7, `${id} : lignes`);
    // Recette entière écrite dans prep : trois parts redonnent ses quantités (à l'arrondi près).
    const full = [[/200 g de farine T150/, qty(m, 'i-farine-t150')], [/20 g d'huile d'olive/, qty(m, 'huile-olive')], [/100 g de fromage blanc 0 %/, qty(m, 'fromage-blanc-0')],
      [/300 g de filet de poulet cru/, qty(m, 'filet-poulet')], [/350 g de [\p{L}-]+ cru/u, qty(m, legume)], [/3 œufs/, qty(m, 'oeufs') / 55], [/150 ml de lait demi-écrémé/, qty(m, 'lait-demi-ecreme')]];
    for (const [re, part] of full) {
      assert.match(m.prep, re, `${id} : prep`);
      const whole = Number(m.prep.match(re)[0].match(/\d+/)[0]);
      assert.ok(Math.abs(3 * part - whole) <= 0.5, `${id} : ${re} ≠ 3 × ${part}`);
    }
    assert.equal(/90 g de cancoillotte/.test(m.prep), avec, `${id} : cancoillotte dans prep`);
    assert.match(m.prep, /Ce repas = ⅓/, id);
  }
});

test('dix quiches : kcal à ±3 % du tableau, densité du tableau, sous les 800 kcal du dîner', async () => {
  const { w } = await setup();
  for (const [id, [kcal, density]] of Object.entries(TABLE)) {
    const m = w.mealIdx.get(id);
    assert.ok(Math.abs(m.totals.kcal - kcal) / kcal <= 0.03, `${id} : ${m.totals.kcal} kcal pour ${kcal}`);
    assert.equal(m.density.label, density, id);
    assert.ok(m.totals.kcal < w.config.density.Dîner.moderateMax, `${id} : sous le seuil de densité`);
    assert.ok(!m.incomplete && !m.tags.includes('Dense'), id);
  }
});

test('farine : ingrédient interne non retouchable ; poulet, légume, huile, fromage blanc, œuf, lait et cancoillotte : aliments retouchables', async () => {
  const { w } = await setup();
  const types = w.config.planner.tune.types;
  for (const id of IDS) {
    const m = w.mealIdx.get(id);
    const farine = m.lines.filter((l) => l.kind === 'internal');
    assert.deepEqual(farine.map((l) => l.id), ['i-farine-t150'], id);
    for (const l of m.lines.filter((x) => x.kind === 'food')) assert.ok(types[l.food.type], `${id} : ${l.id} (${l.food.type}) retouchable`);
  }
});

test('décembre : aucune quiche au brocoli n\'est tirée, les autres peuvent l\'être (brocoli de juin à novembre)', async () => {
  const { ctx } = await setup({ weekChance: 1, month: 12 });
  const seen = new Set();
  for (let seed = 1; seed <= 40; seed += 1) for (const active of [400, 700]) for (const id of Object.keys(partsIn(P.generateWeek(ctx, { seed, days: week(active) })))) seen.add(id);
  assert.ok(![...seen].some((id) => id.includes('brocoli')), 'aucun brocoli en décembre');
  assert.ok(seen.size >= 4, `plusieurs autres quiches tirées : ${[...seen].join(', ')}`);
  const juillet = await setup({ weekChance: 1, month: 7 });
  const ete = new Set();
  for (let seed = 1; seed <= 40; seed += 1) for (const id of Object.keys(partsIn(P.generateWeek(juillet.ctx, { seed, days: week(400) })))) ete.add(id);
  assert.ok([...ete].some((id) => id.includes('brocoli')), 'brocoli en juillet');
});

test('500 semaines : chaque quiche présente 0 ou 3 fois, sur 3 jours distincts et un même créneau ; aucune quiche au-delà de 40 % des paquets', async () => {
  const { ctx } = await setup();
  const per = {};
  let packs = 0;
  for (const active of [400, 700, 1000, 1400]) {
    for (let seed = 1; seed <= 125; seed += 1) {
      for (const [id, list] of Object.entries(partsIn(P.generateWeek(ctx, { seed, days: week(active) })))) {
        assert.equal(list.length, 3, `${id}, graine ${seed}, ${active} kcal`);
        assert.equal(new Set(list.map((x) => x.day)).size, 3, 'jours distincts');
        assert.deepEqual([...new Set(list.map((x) => x.slot))], ['Dîner']);
        per[id] = (per[id] ?? 0) + 1;
        packs += 1;
      }
    }
  }
  assert.ok(packs >= 30, `des paquets de quiche sont tirés (${packs})`);
  for (const [id, n] of Object.entries(per)) assert.ok(n / packs <= 0.4, `${id} : ${n} paquets sur ${packs}`);
});

test('recueil réel avec les quiches : aucun avertissement alimentaire, plafond par repas hors parts (60 graines, quatre profils fictifs)', async () => {
  const { w } = await setup();
  const forbidden = ['legume', 'salmon', 'offal', 'category', 'variety', 'empty-slot', 'missing-meal', 'incomplete'];
  const { maxPerMeal } = w.config.planner.variety;
  let withQuiche = 0;
  for (const [name, profile] of Object.entries({ homme: FICTIVE, femme: FICTIVE_F, leger: FICTIVE_LEGER, lourd: FICTIVE_LOURD })) {
    const ctx = plannerCtx(w, profile);
    for (let i = 0; i < 60; i += 1) {
      const plan = P.generateWeek(ctx, { seed: i * 7919 + 1 });
      const view = P.viewPlan(ctx, plan);
      assert.deepEqual(view.warnings.filter((x) => forbidden.includes(x.code) || x.code === 'batch').map((x) => x.code), [], `${name}, graine ${i}`);
      const count = new Map();
      for (const d of plan.days) for (const [, id] of d.meals) if (!isQuiche(id)) count.set(id, (count.get(id) ?? 0) + 1);
      assert.ok([...count.values()].every((n) => n <= maxPerMeal), `${name}, graine ${i} : plafond par repas hors parts`);
      if (Object.keys(partsIn(plan)).length) withQuiche += 1;
    }
  }
  assert.ok(withQuiche > 0, 'des semaines avec un paquet de quiche sont contrôlées');
});

test('jour avec une part de quiche retouché : lignes dans les bornes de leur type, farine à sa quantité fixe, kcal du jour dans la cible', async () => {
  const { w, ctx } = await setup({ weekChance: 1 });
  const types = w.config.planner.tune.types;
  const gap = w.config.planner.gapWarning;
  let checked = 0;
  let tweaked = 0;
  for (let seed = 1; seed <= 40; seed += 1) {
    const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed, days: week(700) }));
    for (const d of view.days) for (const it of d.items.filter((x) => isQuiche(x.id))) {
      const def = w.mealIdx.get(it.id);
      assert.equal(qty(it.meal, 'i-farine-t150'), 66.7, `${it.id} : farine`);
      for (const t of it.tweaks ?? []) {
        const b = types[def.lines[t.line].food.type];
        assert.ok(t.qty >= t.base * b.min - 1e-6 && t.qty <= t.base * b.max + 1e-6, `${it.id} : ${t.foodId} ${t.qty} (base ${t.base})`);
        tweaked += 1;
      }
      assert.ok(Math.abs(d.delta) <= gap * d.budget, `graine ${seed} : écart ${d.delta} kcal pour ${d.budget}`);
      checked += 1;
    }
  }
  assert.ok(checked >= 30 && tweaked > 0, `${checked} jours de quiche contrôlés, ${tweaked} retouches`);
});

test('liste de courses de la semaine avec les 3 parts : totaux à ±10 % de la recette entière (portions de 1, sans retouche)', async () => {
  const { ctx } = await setup({ weekChance: 1, tune: false, month: 12 });
  const ref = { 'filet-poulet': 300, 'i-farine-t150': 200, oeufs: 165, 'lait-demi-ecreme': 150, 'fromage-blanc-0': 100, 'huile-olive': 20 };
  let checked = 0;
  for (let seed = 1; seed <= 20 && checked < 5; seed += 1) {
    const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed, days: week(700) }));
    const days = view.days.map((d) => ({ ...d, factor: 1, items: d.items.filter((i) => isQuiche(i.id)) })).filter((d) => d.items.length);
    if (!days.length) continue;
    assert.equal(days.length, 3);
    const entries = new Map(shoppingList(ctx, days).groups.flatMap((g) => g.items).map((e) => [e.id, e]));
    for (const [id, grams] of Object.entries(ref)) assert.ok(Math.abs(entries.get(id).qty - grams) / grams <= 0.1, `${id} : ${entries.get(id).qty} pour ${grams}`);
    const legume = [...entries.values()].find((e) => LEGUMES.includes(e.id));
    assert.ok(Math.abs(legume.qty - 350) / 350 <= 0.1, `${legume.id} cru : ${legume.qty} pour 350`);
    checked += 1;
  }
  assert.equal(checked, 5);
});

test('export Notion d\'un repas de quiche : colonnes et tags de l\'export habituel, nom sans virgule, batchParts non exporté', async () => {
  const { w } = await setup();
  const m = w.mealIdx.get('din-quiche-poulet-poireau-cancoillotte');
  const { text, rows } = buildCsv([m], { includePerso: false });
  const [header, line] = text.split('\r\n');
  assert.equal(header, CSV_COLUMNS.join(','));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].length, CSV_COLUMNS.length);
  assert.ok(line.startsWith(`${m.name},`), 'le nom est la première colonne, sans guillemets (aucune virgule)');
  assert.ok(rows[0][CSV_COLUMNS.indexOf('Tags')].split(',').includes('Chaud') || rows[0][CSV_COLUMNS.indexOf('Tags')].includes('Chaud'), 'tag manuel');
  assert.ok(!text.includes('batchParts'));
});

test('quiche et autre repas au poulet dans la semaine : aucun plafond de poulet, aucun avertissement de plus', async () => {
  const { w, ctx } = await setup({ weekChance: 1, month: 12 });
  assert.ok(!/poulet/i.test(JSON.stringify(w.config.planner.rules)), 'aucune règle de poulet dans la configuration');
  const autre = w.meals.find((m) => m.category === 'Dîner' && !isQuiche(m.id) && !m.cheat && m.lines.some((l) => l.id === 'filet-poulet') && mealInSeason(m, 12));
  assert.ok(autre, 'un autre dîner au poulet, de saison en décembre, existe');
  const plan = P.generateWeek(ctx, { seed: 3, days: week(400) });
  const jours = Object.values(partsIn(plan)).flat().map((x) => x.day);
  assert.equal(jours.length, 3, 'un paquet de quiche dans la semaine');
  const libre = plan.days.findIndex((d, i) => !jours.includes(i));
  const id = plan.days[libre].meals.find(([slot]) => slot === 'Dîner')[1];
  const avant = P.viewPlan(ctx, plan).warnings.map((x) => x.code);
  const apres = P.viewPlan(ctx, P.replacePlanMeal(plan, libre, id, autre.id)).warnings.map((x) => x.code);
  assert.deepEqual(apres.filter((c) => !avant.includes(c)), [], 'aucun avertissement nouveau');
});
