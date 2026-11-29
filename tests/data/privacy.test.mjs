// tests/data/privacy.test.mjs : règle n° 1 : un champ de profil personnel dans data/ fait échouer la validation.
// Déplacé tel quel de tests/data.test.mjs (lot 6) : aucun titre ni aucune assertion ne change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateData } from '../../scripts/validate-data.mjs';
import { world } from '../helpers.mjs';

const clone = (x) => structuredClone(x);

test('confidentialité : tout champ de profil personnel dans data/ fait échouer la validation', async () => {
  const w = await world();
  const base = () => ({ foods: clone(w.foods), internal: { schemaVersion: 1, ingredients: clone(w.internal) }, meals: { schemaVersion: 1, meals: w.meals.map((m) => clone(m.def)) }, days: clone(w.days), config: clone(w.config) });
  for (const key of ['age', 'taille', 'poids', 'weightKg', 'heightCm', 'sex', 'bmr', 'restingKcal', 'weightMax']) {
    const d = base();
    d.config.calc[key] = 1;
    assert.ok(validateData(d).errors.some((e) => /profil personnel/.test(e)), key);
    const d2 = base();
    d2.foods.foods[0][key] = 1;
    assert.ok(validateData(d2).errors.some((e) => /profil personnel/.test(e)), `foods.${key}`);
  }
  assert.deepEqual(validateData(base()).errors, [], 'les coefficients génériques (perKg, perCm…) ne sont pas des données personnelles');
});
