// tests/data/ai-config.test.mjs : validation du bloc config.ai (formatVersion, limits, quantityTolerance, tagHints) : cas valide, bloc absent refusé, une erreur par règle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateData } from '../../scripts/validate-data.mjs';
import { world } from '../helpers.mjs';

const clone = (x) => structuredClone(x);

const setup = async () => {
  const w = await world();
  const base = () => ({ foods: clone(w.foods), internal: { schemaVersion: 1, ingredients: clone(w.internal) }, meals: { schemaVersion: 1, meals: w.meals.map((m) => clone(m.def)) }, days: clone(w.days), config: clone(w.config) });
  const errorsOf = (mut) => { const d = base(); mut(d.config); return validateData(d).errors.filter((e) => e.includes('config.ai')); };
  return { w, base, errorsOf };
};

test('ai : le bloc du projet est valide (version 1, limites 120 / 800 / 300, tolérance 0,5, un indice par tag manuel)', async () => {
  const { w, errorsOf } = await setup();
  assert.deepEqual(errorsOf(() => {}), []);
  assert.equal(w.config.ai.formatVersion, 1);
  assert.deepEqual(w.config.ai.limits, { nom: 120, preparation: 800, note: 300 });
  assert.equal(w.config.ai.quantityTolerance, 0.5);
  assert.deepEqual(Object.keys(w.config.ai.tagHints), w.config.manualTags);
});

test('ai : bloc absent refusé', async () => {
  const { base } = await setup();
  const d = base();
  delete d.config.ai;
  assert.ok(validateData(d).errors.some((e) => /config\.ai : bloc manquant/.test(e)));
  d.config.ai = [];
  assert.ok(validateData(d).errors.some((e) => /config\.ai : bloc manquant/.test(e)), 'une liste n\'est pas un bloc');
});

test('ai : une erreur déclenchée par règle', async () => {
  const { errorsOf } = await setup();
  const bad = (mut, re) => { const e = errorsOf(mut); assert.ok(e.some((x) => re.test(x)), `${re} : ${JSON.stringify(e)}`); };
  bad((c) => { c.ai.formatVersion = 2; }, /formatVersion : vaut 1/);
  bad((c) => { delete c.ai.formatVersion; }, /formatVersion/);
  bad((c) => { c.ai.limits = [120, 800, 300]; }, /limits : objet attendu/);
  for (const k of ['nom', 'preparation', 'note']) {
    bad((c) => { c.ai.limits[k] = 0; }, new RegExp(`limits\\.${k} : entier positif`));
    bad((c) => { c.ai.limits[k] = 10.5; }, new RegExp(`limits\\.${k}`));
    bad((c) => { delete c.ai.limits[k]; }, new RegExp(`limits\\.${k}`));
  }
  bad((c) => { c.ai.limits.nom = c.variants.nameMax + 1; }, /limits\.nom : au plus config\.variants\.nameMax/);
  bad((c) => { c.ai.quantityTolerance = -0.1; }, /quantityTolerance : nombre de 0 à 5/);
  bad((c) => { c.ai.quantityTolerance = 5.1; }, /quantityTolerance/);
  bad((c) => { c.ai.quantityTolerance = '0.5'; }, /quantityTolerance/);
  bad((c) => { c.ai.tagHints = []; }, /tagHints : objet attendu/);
  bad((c) => { c.ai.tagHints.Épicé = 'se mange épicé'; }, /« Épicé » n'est pas un tag de manualTags/);
  bad((c) => { delete c.ai.tagHints.Abats; }, /indice manquant pour le tag « Abats »/);
  bad((c) => { c.ai.tagHints.Froid = '  '; }, /indice manquant pour le tag « Froid »/);
  bad((c) => { c.ai.tagHints.Froid = 7; }, /indice manquant pour le tag « Froid »/);
  bad((c) => { c.ai.tagHints.Froid = 'x'.repeat(81); }, /l'indice de « Froid » dépasse 80 caractères/);
  bad((c) => { c.ai.tagHints.Froid = 'se mange\nfroid'; }, /retour à la ligne/);
});

test('ai : un tag ajouté à manualTags sans indice est refusé ; borne de 80 caractères et tolérance 0 ou 5 acceptées', async () => {
  const { errorsOf } = await setup();
  assert.ok(errorsOf((c) => { c.manualTags.push('Épicé'); }).some((x) => /indice manquant pour le tag « Épicé »/.test(x)));
  assert.deepEqual(errorsOf((c) => { c.ai.tagHints.Froid = 'x'.repeat(80); c.ai.quantityTolerance = 0; }), []);
  assert.deepEqual(errorsOf((c) => { c.ai.quantityTolerance = 5; }), []);
});
