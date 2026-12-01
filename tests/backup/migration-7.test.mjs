// tests/backup/migration-7.test.mjs : format 7, fin des catégories de repas (lot 2) — le champ `contexts` des repas perso disparaît.
// Seul fichier de tests, avec la migration (src/backup/migrations.js), à citer ce champ : les sauvegardes de format 6 en contiennent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { APP, FORMAT, MIGRATIONS, emptyUser, migrate, parseBackup, serialize } from '../../src/backup.js';
import { dropMealContexts } from '../../src/backup/migrations.js';
import { meal, user, plan } from './fixtures.mjs';
import { FICTIVE } from '../helpers.mjs';

const old = (id, name, contexts) => ({ ...meal(id, name), contexts });
const f6 = (data) => JSON.stringify({ app: APP, format: 6, exportedAt: '2026-11-29T10:00:00.000Z', data: { ...emptyUser(), profile: { ...FICTIVE }, ...data } });

test('format 7 : une migration 6 → 7 existe (le format courant a depuis passé à 8)', () => {
  assert.ok(FORMAT >= 7);
  assert.equal(typeof MIGRATIONS[6], 'function');
});

test('format 7 : une sauvegarde de format 6 perd `contexts` sur chaque repas perso, rien d\'autre ne change', () => {
  const a = old('perso-a', 'A', ['Jour de repos', 'Sortie courte']);
  const b = old('perso-b', 'B', []);
  const c = meal('perso-c', 'C'); // sans le champ : déjà valide
  const r = parseBackup(f6({ meals: [a, b, c], plan: plan({ month: 7 }), deletedFoods: ['kiwi'] }));
  assert.equal(r.ok, true);
  assert.equal(r.data.meals.length, 3);
  for (const m of r.data.meals) assert.ok(!('contexts' in m), `${m.id} : plus de contextes`);
  const { contexts, ...rest } = a;
  assert.deepEqual(r.data.meals[0], rest, 'les autres champs du repas sont conservés tels quels');
  assert.deepEqual(r.data.plan.month, 7);
  assert.deepEqual(r.data.deletedFoods, ['kiwi']);
});

test('format 7 : la migration est idempotente, et un fichier réexporté est au format courant sans contextes', () => {
  const raw = { meals: [old('perso-a', 'A', ['Jour de repos']), meal('perso-b', 'B')], other: { x: 1 } };
  const once = dropMealContexts(raw);
  assert.deepEqual(dropMealContexts(once), once);
  assert.deepEqual(MIGRATIONS[6](raw), once);
  assert.equal(once.other, raw.other, 'les autres blocs passent sans copie ni changement');
  assert.ok('contexts' in raw.meals[0], 'l\'entrée n\'est pas modifiée en place');
  const out = JSON.parse(serialize(user({ meals: [meal('perso-a', 'A')] }), new Date('2026-11-29T10:00:00Z')));
  assert.equal(out.format, FORMAT);
  assert.ok(!JSON.stringify(out).includes('"contexts"'));
  assert.equal(parseBackup(JSON.stringify(out)).ok, true);
});

test('format 7 : une sauvegarde de format 0 à 5 passe aussi par la migration', () => {
  for (const format of [1, 2, 3, 4, 5]) {
    const r = parseBackup(JSON.stringify({ app: APP, format, data: { profile: { ...FICTIVE }, meals: [old('perso-a', 'A', ['Jour de repos'])], foods: [], foodEdits: {}, deletedFoods: [], replacements: {} } }));
    assert.equal(r.ok, true, `format ${format}`);
    assert.ok(!('contexts' in r.data.meals[0]), `format ${format}`);
  }
  assert.ok(!('contexts' in migrate({ app: APP, data: { meals: [old('perso-a', 'A', ['x'])] } }).meals[0]));
});

test('format 7 : données de forme inattendue : rien ne casse, rien n\'est inventé', () => {
  for (const d of [null, undefined, 'x', 3, [], {}, { meals: 'x' }, { meals: [null, 4, 'x', [], { id: 'a' }] }]) assert.doesNotThrow(() => dropMealContexts(d));
  assert.equal(dropMealContexts(null), null);
  assert.deepEqual(dropMealContexts({ meals: [null, { id: 'a', contexts: ['x'] }] }), { meals: [null, { id: 'a' }] });
});

test('format 7 : un fichier de format supérieur au format courant est refusé', () => {
  assert.match(parseBackup(JSON.stringify({ app: APP, format: FORMAT + 1, data: {} })).error, /version plus récente/);
});
