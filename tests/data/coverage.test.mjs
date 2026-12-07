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

// ------------------------------------------------------------------ règle permanente : un aliment ajouté s'accompagne d'au moins trois repas
// Aliments du recueil avant la règle (102) : seuls exemptés. Tout autre aliment doit être utilisé par au moins trois repas, dont un repas multi-aliments (trois aliments au moins).
const BEFORE_RULE = new Set([
  'barre-dattes', 'barre-nougat', 'pate-de-fruits', 'puree-fruits', 'poudre-isotonique', 'electrolytes',
  'the-froid-citron', 'flocons-avoine', 'muesli-fruits-rouges', 'muesli-chocolat', 'muesli-fruits-secs', 'all-bran',
  'pain-complet-maison', 'galettes-sarrasin', 'pommes-de-terre', 'pates-completes', 'riz-complet',
  'crozets-sarrasin', 'semoule', 'gnocchis-pommes-de-terre', 'gnocchis-patate-douce', 'gnocchis-potimarron',
  'gnocchis-butternut', 'gnocchis-pois-chiches', 'banane', 'kiwi', 'dattes', 'clementine', 'pamplemousse', 'melon',
  'litchis-frais', 'litchis-conserve', 'fruits-rouges-surgeles', 'fraises-surgelees', 'pomme', 'poire', 'figue',
  'prune-reine-claude', 'quetsches', 'mirabelles', 'mangue', 'ananas', 'melange-mangue-ananas-surgele', 'pruneaux',
  'baies-goji', 'compote-maison-pommes', 'concombre', 'courgette', 'champignons', 'poireau', 'carottes',
  'potimarron', 'butternut', 'betterave-cuite', 'pulpe-tomates', 'haricots-verts-conserve', 'carottes-conserve',
  'ratatouille-conserve', 'endive', 'chou-fleur', 'patate-douce', 'oignon', 'pois-chiches', 'haricots-rouges',
  'lentilles-vertes', 'lentilles-corail', 'pois-casses', 'avocat', 'guacamole', 'amandes', 'noix', 'graines-chia',
  'beurre-cacahuetes', 'huile-olive', 'houmous', 'oeufs', 'lait-demi-ecreme', 'lait-poudre-ecreme',
  'fromage-blanc-0', 'carre-frais-0', 'cancoillotte', 'saint-nectaire', 'carre-automnal', 'lait-ecreme',
  'sirop-erable', 'miel', 'confiture-maison', 'confiture-maison-mirabelles', 'cacao-sucre', 'cacao-non-sucre',
  'blanc-poulet-tranches', 'filet-poulet', 'saute-dinde', 'foie-porc', 'foie-boeuf', 'coeur-boeuf', 'rognons-porc',
  'saumon', 'colin', 'thon-conserve', 'sardines-huile-olive', 'crevettes'
]);

test('règle des trois repas : tout aliment ajouté est utilisé par au moins trois repas, dont un multi-aliments', async () => {
  const w = await world();
  assert.equal(BEFORE_RULE.size, 102);
  const added = [...w.foodIdx.keys()].filter((id) => !BEFORE_RULE.has(id));
  assert.ok(['brocoli', 'graines-courge', 'graines-lin'].every((id) => added.includes(id)), 'brocoli, graines de courge et graines de lin sont soumis à la règle');
  for (const id of added) {
    const using = w.meals.filter((m) => m.lines.some((l) => l.kind === 'food' && l.id === id));
    assert.ok(using.length >= 3, `${id} : ${using.length} repas (3 au moins)`);
    assert.ok(using.some((m) => new Set(m.lines.filter((l) => l.kind === 'food').map((l) => l.id)).size >= 3), `${id} : aucun repas multi-aliments`);
  }
});
