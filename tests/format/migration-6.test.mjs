// tests/format/migration-6.test.mjs : format 6, fenêtre de mois (`months`) des aliments perso et des retouches : un fichier de format 5 est lu sans perte.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMAT, MIGRATIONS } from '../../src/store/format/migrations.js';
import { emptyUser, sanitizeUser } from '../../src/store/format/sanitize.js';
import { APP, fromFile, toFile } from './files.mjs';

const food = (id, name, kcal = 100) => ({ id, name, type: 'Autres', state: 'tel quel', unit: 'g', per100: { kcal, protein: 5, carbs: 10, fat: 2, fiber: 1 }, estimated: false });
const user = (o = {}) => ({ ...emptyUser(), ...o });

// ------------------------------------------------------------------ format 6 : fenêtre de mois (`months`) des aliments et des retouches
test('format 6 : un fichier de format 5 est lu sans perte ni changement', () => {
  const u = user({ foods: [food('perso-f1', 'Mon aliment')], foodEdits: { banane: { note: 'modifié' } } });
  const f5 = JSON.stringify({ app: APP, format: 5, exportedAt: '2026-11-20T10:00:00.000Z', data: u });
  const r = fromFile(f5);
  assert.equal(r.ok, true);
  assert.deepEqual(r.data.foods, u.foods);
  assert.deepEqual(r.data.foodEdits, u.foodEdits);
  assert.equal(MIGRATIONS[5]({ x: 1 }).x, 1);
});

test('format 6 : months d\'un aliment utilisateur et d\'une retouche conservés ; months: null conservé', () => {
  const u = user({
    foods: [{ ...food('perso-f1', 'Mon aliment'), season: 'ete', months: [6, 7, 8] }],
    foodEdits: { courgette: { months: [4, 5, 6] }, melon: { months: null } },
  });
  const r = fromFile(toFile(u, new Date('2026-11-20T10:00:00Z')));
  assert.equal(r.ok, true);
  assert.deepEqual(r.data.foods[0].months, [6, 7, 8]);
  assert.deepEqual(r.data.foodEdits.courgette, { months: [4, 5, 6] });
  assert.deepEqual(r.data.foodEdits.melon, { months: null });
  assert.deepEqual(r.data, u);
});

test('format 6 : un months invalide est ignoré sans rejeter l\'aliment ni la retouche', () => {
  const u = user({ foods: [{ ...food('perso-f1', 'Mon aliment'), months: [1, 3] }], foodEdits: { courgette: { months: [13], note: 'ok' }, melon: { months: 'mars' } } });
  const r = sanitizeUser(JSON.parse(JSON.stringify(u)));
  assert.equal(r.foods.length, 1);
  assert.equal('months' in r.foods[0], false);
  assert.deepEqual(r.foodEdits.courgette, { note: 'ok' });
  assert.equal('melon' in r.foodEdits, false, 'une retouche sans clé valide disparaît');
});

