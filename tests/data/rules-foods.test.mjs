// tests/data/rules-foods.test.mjs : règles alimentaires sur les aliments : cacao, huile d'olive, poulet, aliments exclus, liste d'aliments, repas au blender.
// Déplacé de tests/data.test.mjs (lot 6) ; lot 2 : le lait + cacao se limite par les calories actives (tests/planner/numeric-rules.test.mjs), plus par un contexte.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hasMilkCocoa } from '../../src/planner.js';
import { validateData } from '../../scripts/validate-data.mjs';
import { buildFoodIndex, resolveMeal } from '../../src/calc.js';
import { near, world } from '../helpers.mjs';

test('règle : cacao sucré en récupération uniquement, cacao non sucré en repas uniquement', async () => {
  const w = await world();
  for (const m of w.meals) {
    if (m.lines.some((l) => l.id === 'cacao-sucre')) assert.equal(m.category, 'Récupération', m.id);
    if (m.lines.some((l) => l.id === 'cacao-non-sucre')) assert.notEqual(m.category, 'Récupération', m.id);
  }
  for (const id of ['rec-lait-cacao-250', 'rec-lait-cacao-500']) {
    const m = w.mealIdx.get(id);
    assert.ok(hasMilkCocoa(m, w.config), `${id} : repéré comme lait + cacao (réservé aux jours d'au moins milkCocoa.fromActive kcal actives)`);
  }
  const q = (id) => w.mealIdx.get(id).lines.map((l) => [l.id, l.qty]);
  assert.deepEqual(q('rec-lait-cacao-250'), [['lait-demi-ecreme', 250], ['cacao-sucre', 10]]);
  assert.deepEqual(q('rec-lait-cacao-500'), [['lait-demi-ecreme', 500], ['cacao-sucre', 20]]);
});

test('règle : pas d\'huile d\'olive au déjeuner, poulet pesé cru, fromage blanc 0 % (pas de skyr)', async () => {
  const w = await world();
  for (const m of w.meals.filter((x) => x.category === 'Déjeuner')) assert.ok(!m.lines.some((l) => l.id === 'huile-olive'), m.id);
  assert.equal(w.foodIdx.get('filet-poulet').state, 'cru');
  assert.equal(w.foodIdx.get('saute-dinde').state, 'cru');
  assert.ok(![...w.foodIdx.values()].some((f) => /skyr/i.test(f.name)));
});

test('règle : aucun aliment exclu (olives, huiles de noix ou de colza, framboises, vinaigre, herbes, légumes d\'hiver non listés)', async () => {
  const w = await world();
  const banned = /olive(?!s? \(conserve|\b.*sardine)|huile de (noix|colza)|framboise|vinaigre|basilic|persil|ciboulette|coriandre|thym|origan|oignon|échalote|\bail\b|chou|épinard|poivron|batavia|salade verte/i;
  const allowed = new Set(['oignon', 'chou-fleur']); // ajoutés explicitement au recueil (cahier des charges du lot 1) : seuls exceptions à la liste d'exclusion
  for (const f of w.foodIdx.values()) {
    if (/huile d'olive|sardines à l'huile d'olive/i.test(f.name) || allowed.has(f.id)) continue;
    assert.ok(!banned.test(f.name), f.name);
  }
  for (const m of w.meals) {
    const text = `${m.prep} ${m.variant}`.replace(/huile d'olive|l'huile d'olive/gi, '');
    const uses = (id) => m.lines.some((l) => l.id === id); // « oignon » et « brocoli » ne sont tolérés dans le texte que si le repas utilise l'aliment du même nom
    assert.ok(!/vinaigre|framboise|basilic|persil|ciboulette|coriandre|thym|origan|échalote|\bail\b|épinard|poivron|olives\b/i.test(text), `${m.id} : ${text}`);
    if (!uses('oignon')) assert.ok(!/oignon/i.test(text), `${m.id} : ${text}`);
    if (!uses('brocoli')) assert.ok(!/brocoli/i.test(text), `${m.id} : ${text}`);
  }
});

test('règle : les repas du recueil n\'utilisent que les aliments de la liste', async () => {
  const w = await world();
  for (const m of w.meals) for (const l of m.lines) assert.ok(!l.missing, `${m.id} → ${l.missingId}`);
});

test('règle : repas au blender (tag « Blender », mixage dans la préparation, lait écrémé par défaut, jamais pendant l\'effort)', async () => {
  const w = await world();
  const blender = w.meals.filter((m) => m.manualTags.includes('Blender'));
  assert.ok(blender.length >= 20, 'au moins une vingtaine de repas au blender');
  for (const c of ['Petit-déjeuner', 'Collation', 'Récupération', 'Dîner']) assert.ok(blender.some((m) => m.category === c), `repas au blender : ${c}`);
  assert.ok(blender.some((m) => m.category === 'Petit-déjeuner' && m.autoTags.includes(w.config.autoTags.okBeforeEffort.label)), 'au moins un petit-déjeuner « OK avant effort » au blender');
  for (const m of blender) {
    assert.match(m.prep, /mix/i, `${m.id} : la préparation doit mentionner le mixage`);
    assert.notEqual(m.category, "Pendant l'effort", m.id);
    assert.notEqual(m.category, 'Repas plaisir', m.id);
    assert.ok(!m.lines.some((l) => l.id === 'lait-demi-ecreme'), `${m.id} : lait écrémé par défaut dans les recettes au blender`);
    if (m.category === 'Dîner') assert.ok(m.manualTags.includes('Chaud'), `${m.id} : soupes et purées au dîner, servies chaudes`);
  }
  // le déjeuner reste une salade froide : aucune recette au blender à ce créneau
  assert.ok(!blender.some((m) => m.category === 'Déjeuner'));
});

// ------------------------------------------------------------------ champ « court » (lot B, 6.2 et annexe 6.5)
const courtErrors = async (mutate) => {
  const w = await world();
  const d = { foods: structuredClone(w.foods), internal: { schemaVersion: 1, ingredients: structuredClone(w.internal) }, meals: { schemaVersion: 1, meals: w.meals.map((m) => structuredClone(m.def)) }, days: structuredClone(w.days), config: structuredClone(w.config) };
  mutate(d.foods.foods);
  return validateData(d).errors.filter((e) => /court|forme canonique/.test(e));
};

test('court : les 105 aliments du recueil ont un court valide ; formes canoniques uniques, première forme = mot écrit dans un nom', async () => {
  const w = await world();
  const foods = w.foods.foods;
  assert.equal(foods.length, 105);
  assert.ok(foods.every((f) => typeof f.court === 'string'), 'chaque aliment porte court (annexe 6.5)');
  assert.deepEqual(await courtErrors(() => {}), []);
  const canon = foods.map((f) => f.court.split('|')[0]);
  assert.equal(new Set(canon.map((c) => c.toLowerCase())).size, 105);
  const of = (id) => foods.find((f) => f.id === id).court;
  assert.equal(of('flocons-avoine'), "flocons d'avoine|avoine|flocons");
  assert.equal(of('riz-complet'), 'riz complet|riz');
  assert.equal(of('lait-ecreme'), 'lait écrémé|lait');
  assert.equal(of('saint-nectaire'), 'Saint-Nectaire');
  assert.equal(of('oeufs'), 'œufs');
  assert.equal(of('graines-courge'), 'graines de courge|courge');
  assert.equal(of('graines-lin'), 'graines de lin|lin');
  assert.equal(of('brocoli'), 'brocoli');
  // court atteint les aliments résolus du contexte (index des aliments, repas résolus, Planificateur)
  assert.equal(w.foodIdx.get('riz-complet').court, 'riz complet|riz');
  assert.equal(w.mealIdx.get('dej-gros-riz-poulet-haricots').lines.find((l) => l.id === 'riz-complet').food.court, 'riz complet|riz');
});

test('court : chaque règle de 6.2 déclenche une erreur qui commence par le lieu', async () => {
  const set = (id, court) => (foods) => { foods.find((f) => f.id === id).court = court; };
  const one = async (mut, re) => { const e = await courtErrors(mut); assert.ok(e.some((x) => re.test(x) && x.startsWith('aliment « ')), `${re} : ${JSON.stringify(e)}`); };
  await one(set('kiwi', '   '), /court doit être une chaîne non vide/);
  await one(set('kiwi', 42), /court doit être une chaîne non vide/);
  await one(set('kiwi', 'kiwi|kiwis|kiwi vert|le kiwi|un kiwi'), /5 formes \(au plus 4\)/);
  await one(set('kiwi', 'kiwi|'), /1 à 60 attendus/);
  await one(set('kiwi', 'x'.repeat(61)), /61 caractère/);
  await one(set('kiwi', 'kiwi, vert'), /virgule/);
  await one(set('kiwi', 'kiwi|Kiwi'), /en double/);
  await one(set('kiwi', 'kiwis|KÎWI|kiwi'), /en double/); // égalité après fold : accents et casse
  await one(set('kiwi', 'kiwi\nvert'), /saut de ligne/);
  await one(set('kiwi', 'melon'), /forme canonique « melon » est déjà celle de l'aliment « kiwi »/);
  await one(set('kiwi', 'Pomme'), /forme canonique « pomme » est déjà celle de l'aliment « kiwi »/); // comparaison après fold : casse ignorée
  // une forme non canonique peut être partagée entre aliments (riz, lait, muesli…)
  assert.deepEqual(await courtErrors(set('kiwi', 'kiwi|riz')), []);
});

// ------------------------------------------------------------------ graines : macros d'étiquette
test('graines : chia, courge et lin sont à l\'étiquette (sans estimated), macros cohérentes avec les kcal', async () => {
  const w = await world();
  const expected = { 'graines-chia': [488, 18.9, 13.5, 34.8, 22.5], 'graines-courge': [601, 33.1, 3.5, 49.1, 6.1], 'graines-lin': [540, 17.5, 6.9, 44.1, 22.8] };
  const k = w.config.calc.kcalPerGram;
  for (const [id, [kcal, protein, carbs, fat, fiber]] of Object.entries(expected)) {
    const f = w.foodIdx.get(id);
    assert.deepEqual(f.per100, { kcal, protein, carbs, fat, fiber }, id);
    assert.ok(!f.estimated, `${id} : valeurs d'étiquette, sans estimated`);
    assert.equal(f.type, 'Matières grasses et oléagineux', id);
    const rebuilt = k.fat * fat + k.carbs * carbs + k.protein * protein + k.fiber * fiber;
    assert.ok(Math.abs(rebuilt - kcal) / kcal < 0.005, `${id} : kcal ${kcal} ≠ macros ${rebuilt.toFixed(1)}`);
  }
  assert.match(w.foodIdx.get('graines-lin').note, /moulues/, 'graines de lin : « moulues par défaut » dit dans la note');
});

test('chia corrigé : pour 10 g, +0,2 kcal et −1,15 g de fibres par rapport aux anciennes valeurs estimées', async () => {
  const w = await world();
  const before = { kcal: 486, protein: 16.5, carbs: 7.7, fat: 31, fiber: 34 };
  const foods = w.foods.foods.map((f) => (f.id === 'graines-chia' ? { ...f, per100: before, estimated: true } : f));
  const ctxBefore = { ...w.ctx, foodIdx: buildFoodIndex({ foods, internal: w.internal }) };
  for (const id of ['pdj-porridge-banane-chia', 'pdj-smoothie-bowl']) {
    const now = w.mealIdx.get(id);
    assert.equal(now.lines.find((l) => l.id === 'graines-chia').qty, 10, id);
    const old = resolveMeal({ ...now.def, origin: 'recueil' }, ctxBefore);
    near(assert, now.totals.kcal - old.totals.kcal, 0.2, 1e-9);
    near(assert, now.totals.fiber - old.totals.fiber, -1.15, 1e-9);
  }
});
