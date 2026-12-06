// tests/format/start-from-storage.test.mjs : l'appli démarre avec un stockage de chaque format antérieur (1 à 7) : les données sont migrées (lot 7, invariant 10).
// Contenus : tests/sync/upgrade-fixtures.mjs (mêmes formes que les fixtures de migration). Stockage factice, profil FICTIF ; chaque démarrage est une nouvelle instance du store.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORMAT } from '../../src/store/format/migrations.js';
import { DATA, backup } from '../sync/upgrade-fixtures.mjs';
import { fromFile } from './files.mjs';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data');
const load = async (file) => JSON.parse(await readFile(join(DIR, file), 'utf8'));
const memory = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => (memory.has(k) ? memory.get(k) : null), setItem: (k, v) => { memory.set(k, String(v)); }, removeItem: (k) => { memory.delete(k); } },
});
const { PREFIX } = await import('../../src/store/storage.js');
const stored = (key) => JSON.parse(memory.get(`${PREFIX}${key}`));
const plainOf = (v) => JSON.parse(JSON.stringify(v));
let instances = 0;
const boot = async () => {
  instances += 1;
  const S = await import(`../../src/store.js?stored=${instances}`);
  await S.init(load);
  return S;
};
/** Écrit le stockage d'un navigateur resté au format `f` : une clé par donnée, `dataFormat` = f (absent des navigateurs d'avant le format 5 : voir plus bas). */
function seed(f, { dataFormat = true } = {}) {
  memory.clear();
  for (const [k, v] of Object.entries(DATA(f))) memory.set(`${PREFIX}${k}`, JSON.stringify(v));
  memory.set(`${PREFIX}format`, JSON.stringify(1));
  if (dataFormat) memory.set(`${PREFIX}dataFormat`, JSON.stringify(f));
}

for (const f of [1, 2, 3, 4, 5, 6, 7]) {
  test(`démarrage avec un stockage de format ${f} : l'appli démarre, les données sont celles de la migration directe, le format du stockage passe à ${FORMAT}`, async () => {
    seed(f);
    const S = await boot();
    assert.equal(S.state.error, '');
    assert.equal(S.state.ready, true);
    const direct = fromFile(backup(f));
    assert.equal(direct.ok, true);
    assert.deepEqual(plainOf(S.state.user.meals), direct.data.meals);
    assert.deepEqual(plainOf(S.state.user.profile), direct.data.profile);
    assert.deepEqual(plainOf(S.state.user.foodEdits), direct.data.foodEdits);
    assert.deepEqual(plainOf(S.state.user.deletedFoods), direct.data.deletedFoods);
    assert.deepEqual(plainOf(S.state.user.replacements), direct.data.replacements);
    assert.ok(!('longActiveKcal' in S.state.user.profile), 'plus de longActiveKcal');
    if (f >= 3) {
      assert.equal(S.state.user.week.length, 7);
      assert.ok(S.state.user.week.every((d) => Number.isInteger(d.active) && typeof d.cheat === 'boolean'), 'semaine : { active, cheat }');
    } else assert.equal(S.state.user.week, null, 'pas de semaine personnalisée : semaine d\'origine');
    if (f >= 2) {
      assert.ok(Number.isInteger(S.state.day.active) && typeof S.state.day.cheat === 'boolean', '« Ma journée » : { active, cheat }');
      assert.ok(S.state.plan.days.length > 0 && S.state.plan.days.every((d) => Number.isInteger(d.active) && typeof d.cheat === 'boolean'), 'planning : { active, cheat }');
    }
    assert.equal(stored('dataFormat'), FORMAT, 'le format du stockage est à jour');
    assert.deepEqual(stored('meals'), direct.data.meals, 'les repas sont réécrits migrés');
  });
}

test('démarrage avec un navigateur déjà utilisé sans clé dataFormat (format 4 supposé) : les données sont migrées', async () => {
  seed(4, { dataFormat: false });
  const S = await boot();
  assert.equal(S.state.error, '');
  assert.deepEqual(plainOf(S.state.user.meals), fromFile(backup(4)).data.meals);
  assert.equal(stored('dataFormat'), FORMAT);
});

test('démarrage avec un stockage vide : rien à migrer, format courant enregistré', async () => {
  memory.clear();
  const S = await boot();
  assert.equal(S.state.error, '');
  assert.equal(stored('dataFormat'), FORMAT);
  assert.deepEqual(plainOf(S.state.user.meals), []);
});
