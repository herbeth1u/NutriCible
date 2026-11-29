import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../src/calc.js';
import { near, world } from '../helpers.mjs';

const sameMacros = (a, b) => { for (const k of C.MACRO_KEYS) near(assert, a[k], b[k], 1e-9); };

test('foodImpact : liste les repas concernés, kcal avant/après et changements de densité', async () => {
  const w = await world();
  const edited = await world({ edits: { banane: { per100: { kcal: 188, protein: 2, carbs: 41, fat: 0.4, fiber: 4.2 } } } });
  const defs = w.meals.map((m) => m.def);
  const impact = C.foodImpact('banane', w.foodIdx, edited.foodIdx, defs, w.config, w.internal, {});
  assert.ok(impact.length >= 10);
  assert.ok(impact.every((i) => i.after > i.before));
  assert.ok(impact.some((i) => i.densityBefore.id !== i.densityAfter.id));
});

test('un repas perso est résolu par la même fonction que le recueil', async () => {
  const w = await world();
  const def = { ...w.mealIdx.get('din-saumon-butternut-riz').def };
  const a = C.resolveMeal({ ...def, origin: 'recueil' }, w.ctx);
  const b = C.resolveMeal({ ...def, origin: 'perso' }, w.ctx);
  assert.deepEqual(a.totals, b.totals);
  assert.deepEqual(a.tags, b.tags);
  assert.equal(a.density.id, b.density.id);
  assert.equal(b.origin, 'perso');
});

test('aucun total stocké dans les données (hors bloc cheat meal)', async () => {
  const w = await world();
  for (const m of w.meals) {
    for (const k of ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'totals']) assert.ok(!(k in m.def), `${m.id}.${k}`);
    if (m.cheat) assert.ok(m.cheat.kcal >= 2500);
  }
});

test('densité : seuils propres à chaque catégorie', async () => {
  const { config } = await world();
  assert.equal(C.densityOf(520, 'Collation', config).id, 'dense');
  assert.equal(C.densityOf(520, 'Déjeuner', config).id, 'modere');
  assert.equal(C.densityOf(520, 'Dîner', config).id, 'leger');
  assert.equal(C.densityOf(500, 'Déjeuner', config).id, 'leger');
  assert.equal(C.densityOf(500.4, 'Déjeuner', config).id, 'leger'); // comparé à la valeur affichée (500)
  assert.equal(C.densityOf(504, 'Déjeuner', config).id, 'modere'); // affichée : 504
  assert.equal(C.densityOf(506, 'Déjeuner', config).id, 'modere');
  assert.equal(C.densityOf(3000, 'Repas plaisir', config).emoji, '🔴');
  assert.equal(C.densityOf(100, 'Récupération', config).emoji, '🟢');
});

test('tags automatiques : OK avant effort, protéines, fibres, saisonnier', async () => {
  const { config } = await world();
  const t = (o, seasons = [], cat = 'Déjeuner') => C.autoTags({ kcal: 500, protein: 10, carbs: 50, fat: 10, fiber: 2, ...o }, seasons, cat, config);
  assert.deepEqual(t({}), ['OK avant effort']);
  assert.ok(t({ fiber: 6 }).includes('OK avant effort'));
  assert.ok(t({ fiber: 6.4 }).includes('OK avant effort')); // affichée « 6 »
  assert.ok(!t({ fiber: 6.5 }).includes('OK avant effort')); // affichée « 7 »
  assert.ok(!t({}, [], 'Récupération').includes('OK avant effort'));
  assert.ok(t({ protein: 25 }).includes('Riche en protéines'));
  assert.ok(t({ protein: 24.6 }).includes('Riche en protéines')); // affichée « 25 »
  assert.ok(!t({ protein: 24.4 }).includes('Riche en protéines')); // affichée « 24 »
  assert.ok(t({ fiber: 10 }).includes('Riche en fibres'));
  assert.ok(t({}, ['ete']).includes('Saisonnier (été)'));
  assert.ok(t({}, ['automne-hiver']).includes('Saisonnier (automne-hiver)'));
});

test('tag Saisonnier : calculé depuis les aliments à saison (recueil)', async () => {
  const w = await world();
  assert.ok(w.mealIdx.get('dej-ete-melon-poulet').tags.includes('Saisonnier (été)'));
  assert.ok(w.mealIdx.get('din-dinde-curry-potimarron').tags.includes('Saisonnier (automne-hiver)'));
  assert.ok(!w.mealIdx.get('dej-concombre-pois-chiches-thon').tags.some((x) => x.startsWith('Saisonnier')));
});

test('cheat meal : bloc unique aux macros stockées, sans tags automatiques', async () => {
  const w = await world();
  const c = w.mealIdx.get('pla-cheat-buffet');
  assert.equal(c.totals.kcal, 3000);
  assert.equal(c.lines.length, 0);
  assert.equal(c.autoTags.length, 0);
  assert.equal(c.density.id, 'dense');
  assert.equal(c.estimated, true);
});

test('withQuantities : sans retouche applicable, le repas est rendu tel quel', async () => {
  const w = await world();
  const m = w.meals.find((x) => !x.cheat && x.lines.some((l) => l.kind === 'food'));
  assert.equal(C.withQuantities(m, new Map()), m);
  assert.equal(C.withQuantities(m, {}), m);
  const i = m.lines.findIndex((l) => l.kind === 'food');
  assert.equal(C.withQuantities(m, new Map([[i, m.lines[i].qty]])), m, 'quantité identique : pas de retouche');
  assert.equal(C.withQuantities(m, new Map([[99, 50]])), m, 'ligne absente');
  assert.equal(C.withQuantities(m, new Map([[i, -5]])), m, 'quantité négative');
});

test('withQuantities : lignes et totaux égaux à resolveMeal sur une définition aux mêmes quantités ; le caractère du repas ne change pas', async () => {
  const w = await world();
  for (const m of w.meals.filter((x) => !x.cheat && x.lines.some((l) => l.kind === 'food')).slice(0, 40)) {
    const foodLines = m.lines.map((l, i) => [l, i]).filter(([l]) => l.kind === 'food');
    const q = new Map(foodLines.slice(0, 2).map(([l, i]) => [i, Math.round(l.qty * 1.37 * 100) / 100]));
    const t = C.withQuantities(m, q);
    const items = m.def.items.map(([id, g], i) => [id, q.has(i) ? q.get(i) : g]); // lines[i] = def.items[i] pour les aliments de tête de liste
    const ref = C.resolveMeal({ ...m.def, items }, w.ctx);
    assert.equal(t.lines.length, ref.lines.length);
    t.lines.forEach((l, i) => { near(assert, l.qty, ref.lines[i].qty, 1e-9); sameMacros(l.macros, ref.lines[i].macros); });
    sameMacros(t.totals, ref.totals);
    assert.equal(t.tuned, true);
    assert.deepEqual(t.tweaks.map((x) => x.line), [...q.keys()].sort((a, b) => a - b));
    for (const x of t.tweaks) assert.deepEqual([x.foodId, x.base, x.qty], [m.lines[x.line].id, m.lines[x.line].qty, q.get(x.line)]);
    for (const k of ['id', 'name', 'category', 'tags', 'density', 'seasons', 'contexts', 'def']) assert.deepEqual(t[k], m[k], k);
    assert.equal(m.tuned, undefined, 'le repas d\'origine n\'est pas modifié');
  }
});

test('withQuantities : jamais sur une ligne interne, un cheat meal ou un aliment introuvable', async () => {
  const w = await world();
  const internal = w.meals.find((x) => x.lines.some((l) => l.kind === 'internal'));
  const i = internal.lines.findIndex((l) => l.kind === 'internal');
  assert.equal(C.withQuantities(internal, new Map([[i, 500]])), internal);
  const cheat = w.meals.find((x) => x.cheat);
  assert.equal(C.withQuantities(cheat, new Map([[0, 500]])), cheat);
});
