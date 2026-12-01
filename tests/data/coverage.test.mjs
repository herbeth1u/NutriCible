// tests/data/coverage.test.mjs : couverture du recueil (repas par catégorie, aliments utilisés) et semaine type.
// Déplacé de tests/data.test.mjs (lot 6) ; lot 2 : plus de contextes, la couverture se vérifie par catégorie.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from '../helpers.mjs';

test('couverture : au moins 8 repas par catégorie et tous les aliments utilisés', async () => {
  const w = await world();
  for (const c of w.config.categories) assert.ok(w.meals.filter((m) => m.category === c).length >= 8, c);
  const used = new Set(w.meals.flatMap((m) => m.lines.map((l) => l.id)));
  const unused = [...w.foodIdx.keys()].filter((id) => !used.has(id));
  assert.deepEqual(unused, [], 'aliments jamais utilisés');
  for (const t of w.config.manualTags) assert.ok(w.meals.some((m) => m.manualTags.includes(t)), `tag ${t}`);
  assert.ok(w.meals.some((m) => m.seasons.includes('ete')) && w.meals.some((m) => m.seasons.includes('automne-hiver')));
  for (const level of ['leger', 'modere', 'dense']) assert.ok(w.meals.some((m) => m.density.id === level), level);
});

test('semaine type : 7 jours, un libellé, des calories actives entières et un cheat meal booléen', async () => {
  const w = await world();
  assert.equal(w.days.week.length, 7);
  assert.equal(w.days.days, undefined, 'plus de journées types de repas');
  for (const x of w.days.week) assert.ok(x.label && Number.isInteger(x.active) && typeof x.cheat === 'boolean');
  assert.ok(w.days.week.some((x) => x.cheat) && w.days.week.some((x) => x.active >= 750));
});
