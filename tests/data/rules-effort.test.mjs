// tests/data/rules-effort.test.mjs : règles alimentaires autour de l'effort : petits-déjeuners de sortie longue, glucides pendant l'effort, vocabulaire des sorties.
// Déplacé de tests/data.test.mjs (lot 6) ; lot 2 : le petit-déjeuner d'un jour long se choisit par le tag « OK avant effort », plus par un contexte.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { plannerCtx, world } from '../helpers.mjs';

test('règle : petits-déjeuners de jour long digestes (tag « OK avant effort », peu de fibres)', async () => {
  const w = await world();
  const label = w.config.autoTags.okBeforeEffort.label;
  const pdl = w.meals.filter((m) => m.category === 'Petit-déjeuner' && m.autoTags.includes(label));
  assert.ok(pdl.length >= 5);
  for (const m of pdl) {
    assert.ok(m.totals.fiber <= w.config.autoTags.okBeforeEffort.maxFiber, `${m.id} : ${m.totals.fiber.toFixed(1)} g de fibres`);
    assert.ok(!m.lines.some((l) => ['all-bran', 'muesli-fruits-rouges', 'muesli-chocolat', 'muesli-fruits-secs'].includes(l.id)), m.id);
  }
});

test('règle : un jour long ne tire que des petits-déjeuners « OK avant effort » (a ≥ longFrom)', async () => {
  const w = await world();
  const label = w.config.autoTags.okBeforeEffort.label;
  const ctx = plannerCtx(w);
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const plan = P.generateWeek(ctx, { seed }); // semaine type : une sortie longue (1 500) et une moyenne (1 125), toutes deux au-dessus de longFrom
    for (const d of plan.days.filter((x) => ['longue', 'moyenne'].includes(x.dayType))) {
      const [, id] = d.meals.find(([slot]) => slot === 'Petit-déjeuner');
      assert.ok(w.mealIdx.get(id).autoTags.includes(label), `graine ${seed}, ${d.dayType} : ${id}`);
    }
  }
});

test('règle : stratégie glucidique pendant l\'effort (40 à 60 g/h, environ 2/3 solide, 1/3 isotonique)', async () => {
  const w = await world();
  const cases = { 'eff-1h-40g': 1, 'eff-1h30-50g': 1.5, 'eff-2h-50g': 2, 'eff-3h-50g': 3, 'eff-4h-55g': 4, 'eff-5h-60g': 5 };
  for (const [id, hours] of Object.entries(cases)) {
    const m = w.mealIdx.get(id);
    const perHour = m.totals.carbs / hours;
    assert.ok(perHour >= 37 && perHour <= 62, `${id} : ${perHour.toFixed(0)} g/h`);
    const iso = m.lines.filter((l) => l.id === 'poudre-isotonique').reduce((s, l) => s + l.macros.carbs, 0);
    const share = iso / m.totals.carbs;
    assert.ok(share > 0.25 && share < 0.45, `${id} : isotonique ${(share * 100).toFixed(0)} % des glucides`);
  }
});

test('règle : vocabulaire des sorties (courte, moyenne, longue uniquement)', async () => {
  const w = await world();
  const text = JSON.stringify([w.meals.map((m) => m.def), w.days, w.config]);
  assert.ok(!/sortie (légère|facile|intense|très longue|moyenne-longue|modérée|normale)/i.test(text));
  assert.deepEqual(w.config.outings.map((o) => o.label), ['Sortie courte', 'Sortie moyenne', 'Sortie longue']);
  assert.deepEqual(w.config.outings.map((o) => [o.minKcal, o.maxKcal]), [[0, 749], [750, 1499], [1500, null]]);
});
