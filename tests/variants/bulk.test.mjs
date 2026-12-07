// tests/variants/bulk.test.mjs : substitution en masse (planBulk, variantOf) : équivalences 4.2, scénarios 4.3 (semaine de référence figée, profil FICTIVE), statuts, réutilisation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveMeal } from '../../src/calc.js';
import { applyBulk, foodUsage, viewPlan } from '../../src/planner.js';
import { equivalentQty, roundQty } from '../../src/substitute.js';
import { bulkSwaps, planBulk } from '../../src/variants/bulk.js';
import { FICTIVE, plannerCtx, referenceWorld } from '../helpers.mjs';
import { referencePlan } from '../reference-plan.mjs';

const setup = async () => {
  const w = await referenceWorld();
  const ctx = plannerCtx(w, FICTIVE);
  const plan = referencePlan();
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
// le tableau de référence les nomme « recette », mais 86,15 g est la recette 96,15 g retouchée de −10 g. `planBulk` part de la recette.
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
