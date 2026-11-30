// tests/data/rules-foods.test.mjs : règles alimentaires sur les aliments : cacao, huile d'olive, poulet, aliments exclus, liste d'aliments, repas au blender.
// Déplacé de tests/data.test.mjs (lot 6) ; lot 2 : le lait + cacao se limite par les calories actives (tests/planner/numeric-rules.test.mjs), plus par un contexte.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hasMilkCocoa } from '../../src/planner.js';
import { world } from '../helpers.mjs';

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
  const banned = /olive(?!s? \(conserve|\b.*sardine)|huile de (noix|colza)|framboise|vinaigre|basilic|persil|ciboulette|coriandre|thym|origan|oignon|échallote|\bail\b|chou|brocoli|épinard|poivron|batavia|salade verte/i;
  const allowed = new Set(['oignon', 'chou-fleur']); // ajoutés explicitement au recueil (cahier des charges du lot 1) : seuls exceptions à la liste d'exclusion
  for (const f of w.foodIdx.values()) {
    if (/huile d'olive|sardines à l'huile d'olive/i.test(f.name) || allowed.has(f.id)) continue;
    assert.ok(!banned.test(f.name), f.name);
  }
  for (const m of w.meals) {
    const text = `${m.prep} ${m.variant}`.replace(/huile d'olive|l'huile d'olive/gi, '');
    const uses = (id) => m.lines.some((l) => l.id === id); // « oignon » n'est toléré dans le texte que si le repas utilise l'aliment Oignon
    assert.ok(!/vinaigre|framboise|basilic|persil|ciboulette|coriandre|thym|origan|échallote|\bail\b|brocoli|épinard|poivron|olives\b/i.test(text), `${m.id} : ${text}`);
    if (!uses('oignon')) assert.ok(!/oignon/i.test(text), `${m.id} : ${text}`);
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
