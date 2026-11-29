// tests/data/rules-days.test.mjs : règles alimentaires par journée : légumineuses, saumon, abats.
// Déplacé tel quel de tests/data.test.mjs (lot 6) : aucun titre ni aucune assertion ne change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from '../helpers.mjs';

test('règle : légumineuses chaque jour (hors cheat meal), saumon au moins une fois par semaine', async () => {
  const w = await world();
  const lines = (d) => d.items.flatMap(([id]) => w.mealIdx.get(id).lines);
  for (const d of w.days.days) {
    if (d.dayType === 'cheat') continue;
    assert.ok(lines(d).some((l) => l.food?.type === 'Légumineuses'), `légumineuses : ${d.id}`);
  }
  const dayIdx = new Map(w.days.days.map((d) => [d.id, d]));
  assert.ok(w.days.week.some((x) => lines(dayIdx.get(x.day)).some((l) => l.id === 'saumon')), 'saumon dans la semaine type');
});

test('règle : abats limités (au plus un repas d\'abats par journée type) et cuisson à cœur mentionnée', async () => {
  const w = await world();
  const abats = ['foie-porc', 'foie-boeuf', 'coeur-boeuf', 'rognons-porc'];
  for (const d of w.days.days) {
    const n = d.items.filter(([id]) => w.mealIdx.get(id).lines.some((l) => abats.includes(l.id))).length;
    assert.ok(n <= 1, d.id);
  }
  for (const m of w.meals.filter((x) => x.lines.some((l) => abats.includes(l.id)))) {
    assert.ok(m.manualTags.includes('Abats'), m.id);
    if (/foie|rognon/i.test(m.name)) assert.match(m.prep, /cœur/, m.id);
  }
});
