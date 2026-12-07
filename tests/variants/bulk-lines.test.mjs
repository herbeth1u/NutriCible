// tests/variants/bulk-lines.test.mjs : substitution en masse sur des semaines à la main (lignes multiples, noms uniques), contenu des variantes, invariants 3.7 et bulkSwaps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveMeal } from '../../src/calc.js';
import { foodUsage, generateWeek, viewPlan } from '../../src/planner.js';
import { bulkSwaps, planBulk, variantOf } from '../../src/variants/bulk.js';
import { FICTIVE, plannerCtx, referenceWorld } from '../helpers.mjs';
import { referencePlan } from '../reference-plan.mjs';

const setup = async (seed = null) => { // sans graine : la semaine de référence figée
  const w = await referenceWorld();
  const ctx = plannerCtx(w, FICTIVE);
  const plan = seed === null ? referencePlan() : generateWeek(ctx, { seed });
  const view = viewPlan(ctx, plan);
  const plan2 = (foodId, newFoodId, basis, meals = w.meals) => planBulk({ ctx, view, meals, foodId, newFoodId, basis });
  return { w, ctx, plan, view, plan2 };
};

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
