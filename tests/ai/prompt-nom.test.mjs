// Le gabarit demande explicitement de nettoyer les noms pollués par l'application (« (variante) », « (copie) », numéro final).
import test from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATE, renderBlock } from '../../src/ai/prompt.js';

const rule5 = TEMPLATE.split('\n').find((l) => l.startsWith('5. nom'));

test('règle 5 : un reste technique dans le nom est un critère « à corriger »', () => {
  assert.match(rule5, /\(e\) il contient un reste technique/);
  for (const w of ['« (variante) »', '« (copie) »', '(variante) 2', 'sans numéro', 'repas voisins', 'DÉJÀ PRIS', 'différent de celui de chaque autre repas']) assert.ok(rule5.includes(w), w);
});

test('règle 5 : le critère (e) ne rouvre pas la reformulation libre', () => {
  assert.match(rule5, /Hors de ces cas \(a\) à \(e\), ne le reformule jamais/);
});

test('bloc : la ligne « repas voisins » donne les noms déjà pris avec leurs ingrédients, seulement si l\'item en a', () => {
  const lines = [{ name: 'Riz', qty: 100, unit: 'g' }];
  const b = renderBlock({ id: 'v1', category: 'Déjeuner', lines, name: 'Salade (variante)', prep: '', notes: '', tags: [], near: [{ name: 'Salade', lines }] });
  assert.match(b, /\nrepas voisins \(noms déjà pris\) : « Salade » \(Riz 100 g\)\ningrédients/);
  assert.ok(!renderBlock({ id: 'v1', category: 'Déjeuner', lines, name: 'Salade', prep: '', notes: '', tags: [] }).includes('repas voisins'));
});
