// tests/data/rules-effort.test.mjs : règles alimentaires autour de l'effort : petits-déjeuners de sortie longue, glucides pendant l'effort, vocabulaire des sorties.
// Déplacé tel quel de tests/data.test.mjs (lot 6) : aucun titre ni aucune assertion ne change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from '../helpers.mjs';

test('règle : petits-déjeuners avant sortie longue digestes (peu de fibres)', async () => {
  const w = await world();
  const pdl = w.meals.filter((m) => m.contexts.includes('Petit-déjeuner de sortie longue'));
  assert.ok(pdl.length >= 5);
  for (const m of pdl) {
    assert.ok(m.totals.fiber <= 6, `${m.id} : ${m.totals.fiber.toFixed(1)} g de fibres`);
    assert.ok(m.tags.includes('OK avant effort'), m.id);
    assert.ok(!m.lines.some((l) => ['all-bran', 'muesli-fruits-rouges', 'muesli-chocolat', 'muesli-fruits-secs'].includes(l.id)), m.id);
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
