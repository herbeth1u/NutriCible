// tests/planner/bulk-plan.test.mjs : applyBulk, remplacement par rang des occurrences d'une substitution en masse et report des retouches de quantités.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveMeal } from '../../src/calc.js';
import { applyBulk, foodUsage, viewPlan } from '../../src/planner.js';
import { bulkSwaps, planBulk } from '../../src/variants/bulk.js';
import { FICTIVE, plannerCtx, referenceWorld } from '../helpers.mjs';
import { referencePlan } from '../reference-plan.mjs';

const run = async (foodId, newFoodId) => {
  const w = await referenceWorld();
  const ctx = plannerCtx(w, FICTIVE);
  const plan = referencePlan();
  const view = viewPlan(ctx, plan);
  const { variants } = planBulk({ ctx, view, meals: w.meals, foodId, newFoodId });
  const made = variants.filter((v) => v.checked && !v.reuseId).map((v) => resolveMeal({ ...v.draft, id: `perso-${v.key}`, origin: 'perso' }, w.ctx));
  const meals = [...w.meals, ...made];
  const c2 = { ...ctx, meals, mealIdx: new Map(meals.map((m) => [m.id, m])) };
  const swaps = bulkSwaps(variants, (v) => `perso-${v.key}`);
  return { w, ctx, c2, plan, view, variants, swaps, next: applyBulk(c2, plan, swaps) };
};

test('chaque occurrence est remplacée à son rang : jours, créneaux, ordre et repas non concernés inchangés', async () => {
  const { plan, next, swaps } = await run('riz-complet', 'pates-completes');
  const from = new Set(swaps.map((s) => s.fromMealId));
  plan.days.forEach((d, i) => d.meals.forEach(([slot, id], k) => {
    const [slot2, id2] = next.days[i].meals[k];
    assert.equal(slot2, slot);
    if (from.has(id)) assert.equal(id2, swaps.find((s) => s.fromMealId === id).toMealId);
    else assert.equal(id2, id);
  }));
  assert.equal(next.days.length, plan.days.length);
  assert.notEqual(next, plan);
});

test('le planning d\'origine n\'est pas modifié (copie) ; l\'ancien aliment n\'est plus utilisé, le nouveau l\'est 8 fois', async () => {
  const { plan, c2, next } = await run('riz-complet', 'pates-completes');
  const copy = JSON.stringify(plan);
  await run('riz-complet', 'pates-completes');
  assert.equal(JSON.stringify(plan), copy);
  const v = viewPlan(c2, next);
  assert.equal(foodUsage(v.days, 'riz-complet').length, 0);
  assert.equal(foodUsage(v.days, 'pates-completes').length >= 8, true);
});

test('retouches : lignes non substituées identiques, ligne substituée au même rapport sur le nouvel aliment (cas 1 : 86,15 → 93,18 g)', async () => {
  const { plan, next } = await run('riz-complet', 'pates-completes');
  const lundi = next.days[0].tweaks.filter((t) => t[3] === 'pates-completes');
  assert.deepEqual(plan.days[0].tweaks.filter((t) => t[3] === 'riz-complet').map((t) => t[4]), [86.15, 70.77]);
  assert.deepEqual(lundi.map(([s, id, line, food]) => [s, id, line, food]), [['Déjeuner', 'perso-dej-gros-riz-crevettes-haricots-rouges', 0, 'pates-completes'], ['Dîner', 'perso-din-crevettes-mangue-ananas-poeles-riz', 2, 'pates-completes']]);
  assert.deepEqual(lundi.map((t) => t[4]), [93.18, 76.23]);
  assert.equal(next.days[3].tweaks.find((t) => t[1].endsWith('din-veille-colin-riz'))[4], 165.39);
});

test('retouche d\'une ligne non substituée : reportée telle quelle sur la variante', async () => {
  const w = await referenceWorld();
  const ctx = plannerCtx(w, FICTIVE);
  const plan = referencePlan();
  const view = viewPlan(ctx, plan);
  // noix → amandes : les retouches du riz (ligne non substituée) du déjeuner du lundi doivent suivre la variante
  const { variants } = planBulk({ ctx, view, meals: w.meals, foodId: 'noix', newFoodId: 'amandes' });
  const made = variants.map((v) => resolveMeal({ ...v.draft, id: `perso-${v.key}`, origin: 'perso' }, w.ctx));
  const meals = [...w.meals, ...made];
  const c2 = { ...ctx, meals, mealIdx: new Map(meals.map((m) => [m.id, m])) };
  const next = applyBulk(c2, plan, bulkSwaps(variants, (v) => `perso-${v.key}`));
  const rizAvant = plan.days[0].tweaks.find((t) => t[3] === 'riz-complet' && t[1] === 'dej-gros-riz-crevettes-haricots-rouges');
  const rizApres = next.days[0].tweaks.find((t) => t[3] === 'riz-complet' && t[0] === 'Déjeuner');
  assert.deepEqual(rizApres, [rizAvant[0], 'perso-dej-gros-riz-crevettes-haricots-rouges', rizAvant[2], rizAvant[3], rizAvant[4]]);
});

test('un rang qui ne porte plus le repas attendu n\'est pas touché ; rien à changer : même objet', async () => {
  const { c2, plan, swaps } = await run('riz-complet', 'pates-completes');
  const changed = { ...swaps[0], occurrences: [{ dayIndex: 6, mealIndex: 0 }] };
  assert.equal(applyBulk(c2, plan, [changed]), plan);
  assert.equal(applyBulk(c2, plan, []), plan);
  const out = applyBulk(c2, plan, [{ ...swaps[0], occurrences: [{ dayIndex: 99, mealIndex: 0 }, ...swaps[0].occurrences] }]);
  assert.equal(out.days[swaps[0].occurrences[0].dayIndex].meals[swaps[0].occurrences[0].mealIndex][1], swaps[0].toMealId);
});

test('retouche abandonnée si son rapport sort des bornes sur la nouvelle quantité', async () => {
  const { c2, plan, swaps } = await run('riz-complet', 'pates-completes');
  const wild = swaps.map((s) => ({ ...s, lines: s.lines.map((l) => ({ ...l, oldQty: 0.01, newQty: 104 })) })); // ×10 000 : forbidden
  const next = applyBulk(c2, plan, wild);
  for (const d of next.days) for (const t of d.tweaks ?? []) assert.ok(!(t[1].startsWith('perso-') && t[3] === 'pates-completes'), 'aucune retouche hors bornes');
});

test('applyBulk est déterministe et n\'altère pas les budgets ni les ajustements des jours', async () => {
  const a = await run('riz-complet', 'pates-completes');
  const b = await run('riz-complet', 'pates-completes');
  assert.equal(JSON.stringify(a.next), JSON.stringify(b.next));
  a.plan.days.forEach((d, i) => {
    const { meals, tweaks, ...rest } = d;
    const { meals: m2, tweaks: t2, ...rest2 } = a.next.days[i];
    assert.deepEqual(rest2, rest);
    assert.ok(meals && m2 && tweaks !== null && t2 !== null);
  });
});
