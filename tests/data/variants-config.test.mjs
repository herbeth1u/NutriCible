// tests/data/variants-config.test.mjs : validation du bloc config.variants (nameMax, qualifiers) : cas valide, bloc absent refusé, une erreur par règle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateData } from '../../scripts/validate-data.mjs';
import { world } from '../helpers.mjs';

const clone = (x) => structuredClone(x);

const setup = async () => {
  const w = await world();
  const base = () => ({ foods: clone(w.foods), internal: { schemaVersion: 1, ingredients: clone(w.internal) }, meals: { schemaVersion: 1, meals: w.meals.map((m) => clone(m.def)) }, days: clone(w.days), config: clone(w.config) });
  const errorsOf = (mut) => { const d = base(); mut(d.config); return validateData(d).errors.filter((e) => e.includes('config.variants')); };
  return { w, base, errorsOf };
};

test('variants : le bloc du projet est valide (nameMax 120, 31 qualificatifs)', async () => {
  const { w, errorsOf } = await setup();
  assert.deepEqual(errorsOf(() => {}), []);
  assert.equal(w.config.variants.nameMax, 120);
  assert.equal(w.config.variants.qualifiers.length, 31);
});

test('variants : bloc absent refusé', async () => {
  const { base } = await setup();
  const d = base();
  delete d.config.variants;
  assert.ok(validateData(d).errors.some((e) => /config\.variants : bloc manquant/.test(e)));
  d.config.variants = [];
  assert.ok(validateData(d).errors.some((e) => /config\.variants : bloc manquant/.test(e)), 'une liste n\'est pas un bloc');
});

test('variants : une erreur déclenchée par règle', async () => {
  const { errorsOf } = await setup();
  const bad = (mut, re) => { const e = errorsOf(mut); assert.ok(e.some((x) => re.test(x)), `${re} : ${JSON.stringify(e)}`); };
  bad((c) => { c.variants.nameMax = 39; }, /nameMax : entier de 40 à 200/);
  bad((c) => { c.variants.nameMax = 201; }, /nameMax/);
  bad((c) => { c.variants.nameMax = 120.5; }, /nameMax/);
  bad((c) => { c.variants.nameMax = '120'; }, /nameMax/);
  bad((c) => { delete c.variants.nameMax; }, /nameMax/);
  bad((c) => { c.variants.qualifiers = []; }, /qualifiers : liste de mots non vide/);
  bad((c) => { c.variants.qualifiers = 'durs'; }, /qualifiers : liste/);
  bad((c) => { c.variants.qualifiers.push(''); }, /chaque qualificatif est un mot non vide/);
  bad((c) => { c.variants.qualifiers.push(7); }, /chaque qualificatif/);
  bad((c) => { c.variants.qualifiers.push('à point'); }, /« à point » contient une espace/);
  bad((c) => { c.variants.qualifiers.push('a,b'); }, /virgule/);
  bad((c) => { c.variants.qualifiers.push('SAUTÉ'); }, /« SAUTÉ » en double/); // égal à « sauté » après minuscules et accents
  bad((c) => { c.variants.qualifiers.push('saute'); }, /en double/);
});
