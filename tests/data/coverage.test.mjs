// tests/data/coverage.test.mjs : couverture du recueil (repas par catégorie, contextes, aliments utilisés) et journées types.
// Déplacé tel quel de tests/data.test.mjs (lot 6) : aucun titre ni aucune assertion ne change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from '../helpers.mjs';

test('couverture : au moins 8 repas par catégorie, tous les contextes et tous les aliments utilisés', async () => {
  const w = await world();
  for (const c of w.config.categories) assert.ok(w.meals.filter((m) => m.category === c).length >= 8, c);
  for (const c of w.config.contexts) assert.ok(w.meals.some((m) => m.contexts.includes(c)), `contexte ${c}`);
  const used = new Set(w.meals.flatMap((m) => m.lines.map((l) => l.id)));
  const unused = [...w.foodIdx.keys()].filter((id) => !used.has(id));
  assert.deepEqual(unused, [], 'aliments jamais utilisés');
  for (const t of w.config.manualTags) assert.ok(w.meals.some((m) => m.manualTags.includes(t)), `tag ${t}`);
  assert.ok(w.meals.some((m) => m.seasons.includes('ete')) && w.meals.some((m) => m.seasons.includes('automne-hiver')));
  for (const level of ['leger', 'modere', 'dense']) assert.ok(w.meals.some((m) => m.density.id === level), level);
});

test('journées types : une par type de journée, semaine type de 7 jours', async () => {
  const w = await world();
  for (const t of w.config.dayTypes) assert.ok(w.days.days.some((d) => d.dayType === t.id), t.id);
  assert.equal(w.days.week.length, 7);
  const dayIds = new Set(w.days.days.map((d) => d.id));
  for (const x of w.days.week) assert.ok(dayIds.has(x.day));
});
