// tests/variants/bulk.test.mjs : substitution en masse (planBulk, variantOf, bulkSwaps) : équivalences 4.2, scénarios 4.3 (graine 14, profil FICTIVE), statuts, réutilisation, noms uniques, invariants 3.7.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveMeal } from '../../src/calc.js';
import { applyBulk, foodUsage, generateWeek, viewPlan } from '../../src/planner.js';
import { equivalentQty, roundQty } from '../../src/substitute.js';
import { bulkSwaps, planBulk, variantOf } from '../../src/variants/bulk.js';
import { FICTIVE, plannerCtx, world } from '../helpers.mjs';

const SEED = 14;
const setup = async (seed = SEED) => {
  const w = await world();
  const ctx = plannerCtx(w, FICTIVE);
  const plan = generateWeek(ctx, { seed });
  const view = viewPlan(ctx, plan);
  const plan2 = (foodId, newFoodId, basis, meals = w.meals) => planBulk({ ctx, view, meals, foodId, newFoodId, basis });
  return { w, ctx, plan, view, plan2 };
};
/** Variantes créées comme le magasin le fera : un repas perso par variante cochée sans reuseId. */
const created = (w, variants) => variants.filter((v) => v.checked && !v.reuseId).map((v) => resolveMeal({ ...v.draft, id: `perso-${v.key}`, origin: 'perso' }, w.ctx));
const withMeals = (ctx, meals) => ({ ...ctx, meals, mealIdx: new Map(meals.map((m) => [m.id, m])) });
const dayAndSlot = (view, occ) => occ.map((o) => `${view.days[o.dayIndex].label} ${view.days[o.dayIndex].items[o.mealIndex].slot.toLowerCase()}`);

test('équivalences de 4.2 : lait-ecreme → lait-demi-ecreme, banane → pomme, riz-complet → pates-completes (kcal, protéines, glucides)', async () => {
  const { w } = await setup();
  const F = (id) => w.foodIdx.get(id);
  const eq = (a, b) => ['kcal', 'protein', 'carbs'].map((basis) => roundQty(equivalentQty(F(a), 100, F(b), basis)));
  assert.deepEqual(eq('lait-ecreme', 'lait-demi-ecreme'), [73, 106, 98]);
  assert.deepEqual(eq('banane', 'pomme'), [172, 400, 172]);
  assert.deepEqual(eq('riz-complet', 'pates-completes'), [108, 64, 115]);
});

// Table 4.3. « Avant » et « après » sont les quantités affichées par le Planificateur pour la 1re occurrence (retouchées au palier de 5 g de leur type) :
// le tableau des specs les nomme « recette », mais 86,15 g est la recette 96,15 g retouchée de −10 g. `planBulk` part de la recette (invariant 3.7).
const CAS1 = [
  ['dej-gros-riz-crevettes-haricots-rouges', ['lundi déjeuner', 'samedi déjeuner'], 86.15, 93, 96.15, 104, 'Grande salade de pâtes complètes crevettes et haricots rouges'],
  ['din-crevettes-mangue-ananas-poeles-riz', ['lundi dîner'], 70.77, 76, 80.77, 87, 'Crevettes sautées au mélange mangue-ananas et pâtes complètes'],
  ['dej-saumon-pamplemousse', ['mardi déjeuner', 'jeudi déjeuner'], 52.69, 57, 57.69, 62, 'Salade de saumon concombre et pamplemousse avec pâtes complètes'],
  ['din-veille-colin-riz', ['jeudi dîner', 'samedi dîner'], 153.08, 165, 173.08, 187, 'Colin poêlé pâtes complètes et carottes (avant une grosse sortie)'],
  ['dej-gros-riz-poulet-haricots', ['vendredi déjeuner'], 76.15, 82, 96.15, 104, 'Grande salade de pâtes complètes poulet haricots rouges et avocat'],
];
const CAS2 = [
  ['pdj-bol-muesli-fruits-rouges', ['lundi petit-déjeuner'], 10, 11, 10, 11, 'Bol fromage blanc muesli et fruits rouges avec amandes'],
  ['dej-gros-riz-crevettes-haricots-rouges', ['lundi déjeuner', 'samedi déjeuner'], 10, 11, 10, 11, 'Grande salade de riz crevettes et haricots rouges avec amandes'],
  ['col-ete-figues-fb-noix', ['mardi collation', 'jeudi collation'], 10, 11, 10, 11, 'Fromage blanc figues et amandes'],
  ['dej-gros-riz-poulet-haricots', ['vendredi déjeuner'], 20, 22, 15, 17, 'Grande salade de riz poulet haricots rouges et avocat avec amandes'],
  ['pdj-overnight-oats-poire-noix', ['dimanche petit-déjeuner'], 10, 11, 10, 11, 'Overnight oats poire fromage blanc et amandes'],
  ['dej-betterave-lentilles-corail', ['dimanche déjeuner'], 20, 22, 15, 17, 'Salade betterave lentilles corail et amandes'],
];

for (const [titre, foodId, newFoodId, cas, occurrences] of [['cas 1 : riz-complet → pates-completes', 'riz-complet', 'pates-completes', CAS1, 8], ['cas 2 : noix → amandes', 'noix', 'amandes', CAS2, 8]]) {
  test(`4.3 ${titre} : ${occurrences} occurrences, ${cas.length} variantes (pas ${occurrences}), noms, jours et quantités du tableau`, async () => {
    const { w, ctx, plan, view, plan2 } = await setup();
    const F = (id) => w.foodIdx.get(id);
    assert.equal(foodUsage(view.days, foodId).length, occurrences);
    const { variants } = plan2(foodId, newFoodId);
    assert.deepEqual(variants.map((v) => v.sourceMealId), cas.map((c) => c[0]), 'un repas distinct = une variante, dans l\'ordre de première occurrence');
    assert.equal(variants.reduce((n, v) => n + v.occurrences.length, 0), occurrences);
    cas.forEach(([id, jours, avant, apres, recette, variante, nom], i) => {
      const v = variants[i];
      assert.equal(v.name, nom, id);
      assert.equal(v.status, 'ok');
      assert.equal(v.checked, true);
      assert.equal(v.reuseId, null);
      assert.deepEqual(dayAndSlot(view, v.occurrences).map((s) => s.toLowerCase()), jours, id);
      // la table : l'équivalence des quantités affichées avant donne celles d'après (tel quel)
      assert.equal(roundQty(equivalentQty(F(foodId), avant, F(newFoodId), 'kcal')), apres, `${id} : ${avant} → ${apres}`);
      // quantités de la variante : celles de la recette (96,15 → 104), la retouche est reportée par applyBulk
      assert.deepEqual(v.lines.map((l) => [l.oldQty, l.newQty]), [[recette, variante]], id);
      assert.deepEqual(v.draft.items.filter(([f]) => f === newFoodId).map(([, q]) => q).slice(0, 1), [variante]);
    });
    // après applyBulk, la 1re occurrence affiche la quantité du tableau (retouche reportée au même rapport ; arrondi de la variante : 1 g au plus, noix du vendredi et du dimanche)
    const meals = [...w.meals, ...created(w, variants)];
    const c2 = withMeals(ctx, meals);
    const after = viewPlan(c2, applyBulk(c2, plan, bulkSwaps(variants, (v) => `perso-${v.key}`)));
    variants.forEach((v, i) => {
      const o = v.occurrences[0];
      const shown = after.days[o.dayIndex].items[o.mealIndex].meal.lines.find((l) => l.id === newFoodId).qty;
      assert.ok(Math.abs(shown - cas[i][3]) <= 1, `${cas[i][0]} : ${shown} g affichés, tableau ${cas[i][3]} g`);
    });
    assert.equal(foodUsage(after.days, foodId).length, 0, 'l\'ancien aliment a disparu de la semaine');
  });
}

test('statut deja-present : décochée mais activable, les deux lignes sont conservées, jamais fusionnées (cas 12 et 13)', async () => {
  const { plan2 } = await setup();
  const { variants } = plan2('riz-complet', 'avocat');
  const dp = variants.filter((v) => v.status === 'deja-present');
  assert.deepEqual(dp.map((v) => v.sourceMealId).sort(), ['dej-gros-riz-crevettes-haricots-rouges', 'dej-gros-riz-poulet-haricots', 'dej-saumon-pamplemousse']);
  for (const v of dp) {
    assert.equal(v.checked, false);
    assert.equal(v.draft.items.filter(([id]) => id === 'avocat').length, 2, `${v.sourceMealId} : deux lignes d'avocat`);
    assert.equal(v.draft.items.filter(([id]) => id === 'riz-complet').length, 0);
  }
  assert.ok(variants.filter((v) => v.status === 'ok').every((v) => v.checked));
});

test('statut impossible : équivalence nulle (huile d\'olive sans protéines), non cochée (cas 14)', async () => {
  const { plan2 } = await setup();
  const { variants } = plan2('riz-complet', 'huile-olive', 'protein');
  assert.equal(variants.length, 5);
  for (const v of variants) {
    assert.equal(v.status, 'impossible');
    assert.equal(v.checked, false);
    assert.equal(v.reuseId, null);
    assert.ok(v.lines.every((l) => l.newQty === null));
  }
  assert.equal(plan2('riz-complet', 'huile-olive', 'kcal').variants.some((v) => v.status === 'impossible'), false, 'même aliment, autre base : possible');
});

test('aliment inconnu, identique ou semaine sans l\'aliment : aucune variante', async () => {
  const { plan2 } = await setup();
  assert.deepEqual(plan2('riz-complet', 'riz-complet').variants, []);
  assert.deepEqual(plan2('riz-complet', 'inconnu').variants, []);
  assert.deepEqual(plan2('crozets-sarrasin', 'semoule').variants, []);
});

test('reuseId : une variante identique existante est réutilisée, sans repas créé ; son nom est le sien (cas 15)', async () => {
  const { w, ctx, plan, view } = await setup();
  const first = planBulk({ ctx, view, meals: w.meals, foodId: 'riz-complet', newFoodId: 'pates-completes' }).variants;
  const meals = [...w.meals, ...created(w, first)];
  const again = planBulk({ ctx: withMeals(ctx, meals), view, meals, foodId: 'riz-complet', newFoodId: 'pates-completes' }).variants;
  assert.equal(again.length, 5);
  again.forEach((v, i) => {
    assert.equal(v.reuseId, `perso-${first[i].key}`);
    assert.equal(v.name, first[i].name, 'pas de suffixe 2 : c\'est le repas existant');
    assert.equal(v.checked, true);
  });
  assert.equal(created(w, again).length, 0, 'aucun repas à créer');
  assert.deepEqual(again.map((v) => v.occurrences), first.map((v) => v.occurrences));
  assert.ok(plan);
});

test('une variante identique du recueil lui-même est aussi réutilisée', async () => {
  const { w, ctx, view } = await setup();
  const src = w.mealIdx.get('dej-gros-riz-crevettes-haricots-rouges');
  const twinDef = { ...src.def, id: 'recueil-jumeau', name: 'Jumeau', items: src.def.items.map(([id, g]) => (id === 'riz-complet' ? ['pates-completes', 104] : [id, g])) };
  const twin = resolveMeal({ ...twinDef, origin: 'recueil' }, w.ctx);
  const meals = [...w.meals, twin];
  const v = planBulk({ ctx: withMeals(ctx, meals), view, meals, foodId: 'riz-complet', newFoodId: 'pates-completes' }).variants.find((x) => x.sourceMealId === src.id);
  assert.equal(v.reuseId, 'recueil-jumeau');
  assert.equal(v.name, 'Jumeau');
});

// Semaine à la main : foodUsage ne lit que les jours (étiquette, facteur, repas par créneau).
const handView = (...entries) => ({ days: entries.map((meals, i) => ({ label: ['Lundi', 'Mardi', 'Mercredi'][i], factor: 1, items: meals.map((meal, k) => ({ slot: ['Déjeuner', 'Dîner'][k], meal })) })) });
const custom = (w, id, name, items) => resolveMeal({ id, name, category: 'Déjeuner', tags: [], items, internal: [], prep: 'p', variant: 'v', notes: 'n', origin: 'perso' }, w.ctx);

test('plusieurs lignes du même aliment dans un repas : toutes remplacées, chacune avec sa quantité, jamais fusionnées (cas 12)', async () => {
  const { w, ctx } = await setup();
  const m = custom(w, 'perso-deux-riz', 'Riz et riz', [['riz-complet', 60], ['crevettes', 100], ['riz-complet', 40]]);
  const meals = [m];
  const { variants } = planBulk({ ctx: { ...ctx, meals }, view: handView([m]), meals, foodId: 'riz-complet', newFoodId: 'pates-completes' });
  assert.equal(variants.length, 1);
  const [v] = variants;
  assert.deepEqual(v.lines.map((l) => [l.line, l.foodIndex, l.oldQty, l.newQty]), [[0, 0, 60, 65], [2, 2, 40, 43]]);
  assert.deepEqual(v.draft.items, [['pates-completes', 65], ['crevettes', 100], ['pates-completes', 43]]);
  assert.equal(v.status, 'ok');
  assert.deepEqual(v.occurrences, [{ dayIndex: 0, mealIndex: 0 }]);
});

test('deux noms identiques dans l\'aperçu : le second reçoit le suffixe de uniqueMealName (cas 19)', async () => {
  const { w, ctx } = await setup();
  const a = custom(w, 'perso-a', 'Salade de riz', [['riz-complet', 60], ['crevettes', 100]]);
  const b = custom(w, 'perso-b', 'Salade de riz (copie)', [['riz-complet', 80], ['crevettes', 100]]); // même nom une fois « (copie) » retiré
  const meals = [a, b];
  const { variants } = planBulk({ ctx: { ...ctx, meals }, view: handView([a, b]), meals, foodId: 'riz-complet', newFoodId: 'pates-completes' });
  assert.deepEqual(variants.map((v) => v.name), ['Salade de pâtes complètes', 'Salade de pâtes complètes 2']);
  assert.deepEqual(variants.map((v) => v.draft.name), ['Salade de pâtes complètes', 'Salade de pâtes complètes 2']);
  // un nom déjà pris par un repas existant : suffixe aussi
  const c = custom(w, 'perso-c', 'Salade de pâtes complètes', [['pates-completes', 50]]);
  const again = planBulk({ ctx: { ...ctx, meals: [a, b, c] }, view: handView([a, b]), meals: [a, b, c], foodId: 'riz-complet', newFoodId: 'pates-completes' }).variants;
  assert.deepEqual(again.map((v) => v.name), ['Salade de pâtes complètes 2', 'Salade de pâtes complètes 3']);
});

test('contenu d\'une variante (3.5) : catégorie, tags, temps recopiés ; variant vide ; note automatique ; prep inchangée', async () => {
  const { w, ctx, plan2 } = await setup();
  const { variants } = plan2('riz-complet', 'pates-completes');
  const v = variants[0];
  const src = w.mealIdx.get(v.sourceMealId);
  assert.equal(v.draft.id, null);
  assert.equal(v.draft.category, src.category);
  assert.deepEqual(v.draft.tags, src.manualTags);
  assert.equal(v.draft.time, src.time);
  assert.equal(v.draft.prep, src.prep);
  assert.deepEqual(v.draft.internal, src.lines.filter((l) => l.kind === 'internal').map((l) => [l.id, l.qty]));
  assert.equal(v.draft.variant, '');
  assert.equal(v.draft.notes, `Variante de « ${src.name} » : ${w.foodIdx.get('riz-complet').name} remplacé par ${w.foodIdx.get('pates-completes').name}. La préparation décrit le repas d'origine : adapte-la si besoin.`);
  assert.deepEqual(Object.keys(v.draft).sort(), ['category', 'id', 'internal', 'items', 'name', 'notes', 'prep', 'tags', 'time', 'variant']);
  assert.ok(ctx);
});

test('variantOf : le calcul d\'une variante est le même pour la substitution en masse et pour une ligne isolée', async () => {
  const { w, ctx, plan2 } = await setup();
  const { variants } = plan2('riz-complet', 'pates-completes');
  const v = variants[4]; // un seul riz dans le repas
  const src = w.mealIdx.get(v.sourceMealId);
  const one = variantOf(src, [{ foodIndex: v.lines[0].foodIndex, qty: v.lines[0].newQty }], 'pates-completes', { ...ctx, meals: w.meals }, []);
  assert.deepEqual(one.draft, { ...v.draft, name: one.name });
  assert.equal(one.draft.name, v.name);
  assert.equal(one.status, 'ok');
  assert.equal(one.oldFoodId, 'riz-complet');
});

test('invariants 3.7 sur 30 graines : au plus une variante par repas distinct, écart de kcal borné par l\'arrondi, noms uniques et au plus nameMax', async () => {
  for (let seed = 1; seed <= 30; seed += 1) {
    const { w, ctx, view } = await setup(seed);
    const used = view.shopping.groups.flatMap((g) => g.items).filter((e) => e.kind === 'food');
    for (const e of used.slice(0, 4)) {
      const base = w.foodIdx.get(e.id);
      const newId = [...w.foodIdx.values()].find((f) => f.type === base.type && f.id !== base.id && !f.recipe)?.id;
      if (!newId) continue;
      const { variants } = planBulk({ ctx, view, meals: w.meals, foodId: e.id, newFoodId: newId });
      const distinct = new Set(foodUsage(view.days, e.id).map((r) => r.mealId));
      assert.ok(variants.length <= distinct.size && variants.length === distinct.size, `graine ${seed} ${e.id} : ${variants.length} variantes pour ${distinct.size} repas distincts`);
      const names = new Set();
      for (const v of variants) {
        const src = w.mealIdx.get(v.sourceMealId);
        assert.ok(v.name.length > 0 && v.name.length <= w.config.variants.nameMax);
        assert.ok(!names.has(v.name.toLowerCase()), `nom en double : ${v.name}`);
        names.add(v.name.toLowerCase());
        if (v.status === 'impossible') continue;
        const made = resolveMeal({ ...v.draft, id: 'x', origin: 'perso' }, w.ctx);
        const bound = v.lines.length * 0.5 * w.foodIdx.get(newId).per100.kcal / 100 + 1e-6;
        assert.ok(Math.abs(made.totals.kcal - src.totals.kcal) <= bound, `graine ${seed} ${v.sourceMealId} : écart ${made.totals.kcal - src.totals.kcal} > ${bound}`);
      }
    }
  }
});

test('bulkSwaps : seules les variantes cochées et possibles, avec le repas créé ou réutilisé', async () => {
  const { plan2 } = await setup();
  const { variants } = plan2('riz-complet', 'pates-completes');
  variants[1].checked = false;
  const swaps = bulkSwaps(variants, (v) => (v.sourceMealId === variants[2].sourceMealId ? null : `perso-${v.key}`));
  assert.deepEqual(swaps.map((s) => s.fromMealId), [variants[0], variants[3], variants[4]].map((v) => v.sourceMealId), 'décochée et sans repas : écartées');
  assert.deepEqual(swaps[0], { fromMealId: variants[0].sourceMealId, toMealId: `perso-${variants[0].key}`, lines: [{ line: 0, oldQty: 96.15, newQty: 104, newFoodId: 'pates-completes' }], occurrences: variants[0].occurrences });
});
