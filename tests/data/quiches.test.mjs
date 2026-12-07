// tests/data/quiches.test.mjs : les dix quiches au poulet du recueil (plat à manger en 3 fois) : données, calculs, farine, export Notion, autre repas au poulet. Données réelles du recueil ; profils fictifs uniquement. Le tirage est dans quiches-draw et quiches-weeks.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { CSV_COLUMNS, buildCsv } from '../../src/notion-export.js';
import { mealInSeason } from '../../src/season.js';
import { LEGUMES, IDS, isQuiche, TABLE, PART, LEG_QTY, qty, setup, week, partsIn } from './quiches-helpers.mjs';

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
