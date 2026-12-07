import test from 'node:test';
import assert from 'node:assert/strict';
import { validateData } from '../../scripts/validate-data.mjs';
import { world } from '../helpers.mjs';

const clone = (x) => structuredClone(x);

// ------------------------------------------------------------------ fenêtres de mois (months)
const WINDOWS = {
  courgette: ['ete', [3, 4, 5, 6, 7, 8, 9]], figue: ['ete', [8, 9, 10]], 'litchis-frais': ['automne-hiver', [1, 12]], melon: ['ete', [6, 7, 8, 9]],
  'prune-reine-claude': ['ete', [7, 8, 9, 10]], quetsches: ['ete', [7, 8, 9, 10]], mirabelles: ['ete', [8, 9]],
  pomme: ['automne-hiver', [1, 2, 3, 4, 5, 10, 11, 12]], poire: ['automne-hiver', [1, 2, 3, 4, 9, 10, 11, 12]], endive: ['automne-hiver', [1, 2, 3, 4, 10, 11, 12]],
  'chou-fleur': ['automne-hiver', [1, 2, 3, 10, 11, 12]], potimarron: ['automne-hiver', [1, 2, 10, 11, 12]], butternut: ['automne-hiver', [1, 2, 10, 11, 12]],
  'gnocchis-potimarron': ['automne-hiver', [1, 2, 10, 11, 12]], 'gnocchis-butternut': ['automne-hiver', [1, 2, 10, 11, 12]],
  kiwi: ['automne-hiver', [1, 2, 3, 4, 5, 11, 12]], clementine: ['automne-hiver', [1, 2, 3, 11, 12]], pamplemousse: ['automne-hiver', [1, 2, 3, 12]],
  poireau: ['automne-hiver', [1, 2, 3, 4, 9, 10, 11, 12]], brocoli: ['ete', [6, 7, 8, 9, 10, 11]],
};

test('fenêtres de mois : les 20 fenêtres validées sont dans le recueil, et aucune autre', async () => {
  const w = await world();
  const withMonths = w.foods.foods.filter((f) => f.months !== undefined);
  assert.deepEqual(withMonths.map((f) => f.id).sort(), Object.keys(WINDOWS).sort());
  for (const f of withMonths) {
    assert.deepEqual(f.months, WINDOWS[f.id][1], f.id);
    assert.equal(f.season, WINDOWS[f.id][0], `saison de ${f.id}`);
  }
});

test('fenêtres de mois : la validation refuse months invalide ou sans saison', async () => {
  const w = await world();
  const base = () => ({ foods: clone(w.foods), internal: { schemaVersion: 1, ingredients: clone(w.internal) }, meals: { schemaVersion: 1, meals: w.meals.map((m) => clone(m.def)) }, days: w.days, config: w.config });
  const has = (d, re) => validateData(d).errors.some((e) => re.test(e));
  const i = base().foods.foods.findIndex((f) => f.id === 'courgette');
  for (const bad of [[1, 3], [13], [2, 2], [], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 'mars']) {
    const d = base(); d.foods.foods[i].months = bad;
    assert.ok(has(d, /months invalide/), JSON.stringify(bad));
  }
  const d = base(); delete d.foods.foods[i].season;
  assert.ok(has(d, /months exige une saison/));
  assert.deepEqual(validateData(base()).errors, []);
});

test('fenêtres de mois : aucun repas du recueil n\'a de fenêtre commune vide', async () => {
  const w = await world();
  for (const m of w.meals) assert.ok(m.seasonMonths === null || m.seasonMonths.length > 0, `${m.id} : ${JSON.stringify(m.seasonMonths)}`);
  assert.deepEqual(w.mealIdx.get('dej-ete-melon-poulet').seasonMonths, [6, 7, 8, 9]);
  assert.deepEqual(w.mealIdx.get('din-poulet-brocoli-riz').seasonMonths, [6, 7, 8, 9, 10, 11], 'repas au brocoli : juin à novembre');
  for (const id of ['courgette', 'figue', 'pamplemousse', 'brocoli']) assert.ok(w.meals.some((m) => m.lines.some((l) => l.id === id) && m.seasonMonths), id);
});
