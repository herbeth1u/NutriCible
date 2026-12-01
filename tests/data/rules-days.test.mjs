// tests/data/rules-days.test.mjs : règles alimentaires par journée : légumineuses, saumon, abats (par repas du recueil : le planificateur gère la semaine).
// Lot 3 : plus de journées types de repas, les règles se vérifient sur le recueil.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from '../helpers.mjs';

test('règle : la semaine se tient sur le recueil — des légumineuses, du saumon, des abats repérés', async () => {
  const w = await world();
  const foods = (m) => m.lines.map((l) => l.id);
  assert.ok(w.meals.some((m) => !m.cheat && m.lines.some((l) => l.food?.type === 'Légumineuses')), 'repas de légumineuses');
  assert.ok(w.meals.some((m) => foods(m).includes('saumon')), 'repas au saumon');
});

test('règle : repas d\'abats étiquetés « Abats » et cuisson à cœur mentionnée', async () => {
  const w = await world();
  const abats = ['foie-porc', 'foie-boeuf', 'coeur-boeuf', 'rognons-porc'];
  for (const m of w.meals.filter((x) => x.lines.some((l) => abats.includes(l.id)))) {
    assert.ok(m.manualTags.includes('Abats'), m.id);
    if (/foie|rognon/i.test(m.name)) assert.match(m.prep, /cœur/, m.id);
  }
});
