// tests/data/manifest-errors.test.mjs : chaque erreur de scripts/validate/manifest.js est déclenchée par un cas minimal (données fictives en mémoire).
// Le manifeste réel est vérifié par tests/data/manifest.test.mjs et par `npm run validate`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateManifest, validateManifestAt, VOLUME_MAX } from '../../scripts/validate/manifest.js';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data');

const manifest = () => ({
  schemaVersion: 1, config: 'config.json', days: 'days.json', internal: 'internal-ingredients.json',
  foods: [{ file: 'foods/legumes.json', type: 'Légumes' }, { file: 'foods/fruits.json', type: 'Fruits' }],
  meals: [{ file: 'meals/dejeuner-1.json', category: 'Déjeuner' }, { file: 'meals/dejeuner-2.json', category: 'Déjeuner' }, { file: 'meals/diner-1.json', category: 'Dîner' }],
});
const volume = (key, field, group, ids, size = 500) => ({ size, json: { schemaVersion: 1, [key]: ids.map((id) => ({ id, [field]: group })) } });
const files = () => new Map([
  ['manifest.json', { size: 400, json: manifest() }],
  ['config.json', { size: 10, json: {} }], ['days.json', { size: 10, json: {} }], ['internal-ingredients.json', { size: 10, json: {} }],
  ['foods/legumes.json', volume('foods', 'type', 'Légumes', ['carotte', 'poireau'])],
  ['foods/fruits.json', volume('foods', 'type', 'Fruits', ['pomme'])],
  ['meals/dejeuner-1.json', volume('meals', 'category', 'Déjeuner', ['d1', 'd2'])],
  ['meals/dejeuner-2.json', volume('meals', 'category', 'Déjeuner', ['d3'])],
  ['meals/diner-1.json', volume('meals', 'category', 'Dîner', ['n1'])],
]);
const errorsOf = (mutate) => { const m = manifest(); const f = files(); mutate(m, f); return validateManifest(m, f); };
const has = (errors, re) => assert.ok(errors.some((e) => re.test(e)), `${re} : ${JSON.stringify(errors)}`);

test('manifeste (erreurs) : le cas de référence est valide', () => {
  assert.deepEqual(errorsOf(() => {}), []);
});

test('manifeste (erreurs) : structure du manifeste (fichiers uniques, listes de { file, type } ou { file, category })', () => {
  has(errorsOf((m) => { delete m.config; }), /« config » \(nom de fichier\) attendu/);
  has(errorsOf((m) => { m.days = 3; }), /« days » \(nom de fichier\) attendu/);
  has(errorsOf((m) => { delete m.internal; }), /« internal » \(nom de fichier\) attendu/);
  has(errorsOf((m) => { m.foods = 'foods/legumes.json'; }), /« foods » \(liste de \{ file, type \}\) attendu/);
  has(errorsOf((m) => { delete m.meals; }), /« meals » \(liste de \{ file, category \}\) attendu/);
  has(errorsOf((m) => { delete m.foods[1].type; }), /foods\[1\] : \{ file, type \} attendu/);
  has(errorsOf((m) => { m.meals[2].category = ' '; }), /meals\[2\] : \{ file, category \} attendu/);
  has(errorsOf((m) => { m.meals[0] = { category: 'Déjeuner' }; }), /meals\[0\] : \{ file, category \} attendu/);
});

test('manifeste (erreurs) : un fichier listé deux fois', () => {
  has(errorsOf((m) => { m.meals.push({ file: 'meals/diner-1.json', category: 'Dîner' }); }), /fichier listé deux fois dans manifest\.json : meals\/diner-1\.json/);
  has(errorsOf((m) => { m.days = m.config; }), /fichier listé deux fois dans manifest\.json : config\.json/);
});

test('manifeste (erreurs) : un fichier listé mais absent de data/', () => {
  has(errorsOf((m, f) => { f.delete('meals/dejeuner-2.json'); }), /listé dans manifest\.json mais absent de data\/ : meals\/dejeuner-2\.json/);
  has(errorsOf((m, f) => { f.delete('days.json'); }), /absent de data\/ : days\.json/);
});

test('manifeste (erreurs) : un fichier de data/ absent du manifeste (volume oublié)', () => {
  has(errorsOf((m, f) => { f.set('meals/diner-2.json', volume('meals', 'category', 'Dîner', ['n2'])); }), /dans data\/ mais absent de manifest\.json \(volume oublié \?\) : meals\/diner-2\.json/);
});

test('manifeste (erreurs) : un volume illisible, sans schemaVersion 1 ou sans tableau non vide', () => {
  has(errorsOf((m, f) => { f.set('foods/fruits.json', { size: 20, error: 'Unexpected token' }); }), /data\/foods\/fruits\.json : JSON illisible \(Unexpected token\)/);
  has(errorsOf((m, f) => { f.get('foods/fruits.json').json.schemaVersion = 2; }), /foods\/fruits\.json : schemaVersion 1 attendu/);
  has(errorsOf((m, f) => { delete f.get('meals/diner-1.json').json.schemaVersion; }), /meals\/diner-1\.json : schemaVersion 1 attendu/);
  has(errorsOf((m, f) => { f.get('meals/diner-1.json').json.meals = []; }), /meals\/diner-1\.json : tableau « meals » non vide attendu/);
  has(errorsOf((m, f) => { delete f.get('foods/legumes.json').json.foods; }), /foods\/legumes\.json : tableau « foods » non vide attendu/);
});

test('manifeste (erreurs) : un repas hors de la catégorie de son volume, un aliment hors du type de son volume', () => {
  has(errorsOf((m, f) => { f.get('meals/dejeuner-2.json').json.meals[0].category = 'Dîner'; }), /meals\/dejeuner-2\.json : « d3 » a category « Dîner », le manifeste attend « Déjeuner »/);
  has(errorsOf((m, f) => { f.get('foods/fruits.json').json.foods[0].type = 'Légumes'; }), /foods\/fruits\.json : « pomme » a type « Légumes », le manifeste attend « Fruits »/);
  has(errorsOf((m, f) => { delete f.get('foods/fruits.json').json.foods[0].type; }), /« pomme » a type « undefined »/);
});

test('manifeste (erreurs) : un identifiant de repas ou d\'aliment en double entre deux volumes', () => {
  has(errorsOf((m, f) => { f.get('meals/diner-1.json').json.meals[0].id = 'd1'; f.get('meals/diner-1.json').json.meals[0].category = 'Dîner'; }), /identifiant en double \(meals\) : « d1 » dans meals\/dejeuner-1\.json et meals\/diner-1\.json/);
  has(errorsOf((m, f) => { f.get('foods/fruits.json').json.foods[0].id = 'carotte'; }), /identifiant en double \(foods\) : « carotte » dans foods\/legumes\.json et foods\/fruits\.json/);
});

test('manifeste (erreurs) : un volume de plus de 12 Ko', () => {
  assert.equal(VOLUME_MAX, 12000);
  assert.deepEqual(errorsOf((m, f) => { f.get('meals/dejeuner-1.json').size = VOLUME_MAX; }), [], '12 Ko pile est accepté');
  has(errorsOf((m, f) => { f.get('meals/dejeuner-1.json').size = VOLUME_MAX + 1; }), /`data\/meals\/dejeuner-1\.json` pèse 12,0 Ko \(12 max\) : crée le volume suivant de « Déjeuner » et inscris-le dans manifest\.json, voir docs\/organisation-du-code\.md/);
  has(errorsOf((m, f) => { f.get('foods/legumes.json').size = 17250; }), /`data\/foods\/legumes\.json` pèse 17,3 Ko \(12 max\) : crée le volume suivant de « Légumes »/);
});

test('manifeste (erreurs) : volumes de repas nommés <catégorie>-<n>.json, numérotés de 1 et consécutifs', () => {
  const rename = (m, f, i, to) => { const from = m.meals[i].file; f.set(to, f.get(from)); f.delete(from); m.meals[i].file = to; };
  has(errorsOf((m, f) => { rename(m, f, 1, 'meals/dejeuner-3.json'); }), /meals\/dejeuner-3\.json : numéro 2 attendu/);
  has(errorsOf((m, f) => { rename(m, f, 0, 'meals/dejeuner-2.json'); m.meals[1].file = 'meals/dejeuner-3.json'; f.set('meals/dejeuner-3.json', volume('meals', 'category', 'Déjeuner', ['d3'])); }), /numéro 1 attendu/);
  has(errorsOf((m, f) => { rename(m, f, 1, 'meals/dej-2.json'); }), /« Déjeuner » : un seul nom de base attendu, dejeuner, dej/);
  has(errorsOf((m, f) => { rename(m, f, 2, 'meals/diner.json'); }), /meals\/diner\.json : nom attendu <catégorie>-<n>\.json/);
  has(errorsOf((m) => { m.meals.splice(1, 0, m.meals.pop()); }), /« Déjeuner » : ses volumes doivent se suivre dans le manifeste/);
});

test('manifeste (erreurs) : sur disque, validateManifestAt lit data/ et signale un volume oublié et un JSON illisible', async () => {
  assert.deepEqual(await validateManifestAt(DATA), [], 'les données du projet sont cohérentes');
  const tmp = await mkdtemp(join(tmpdir(), 'nutricible-data-'));
  try {
    await cp(DATA, tmp, { recursive: true });
    await writeFile(join(tmp, 'meals', 'diner-9.json'), '{ "schemaVersion": 1, "meals": [] }\n');
    await writeFile(join(tmp, 'foods', 'cassé.json'), '{ pas du json');
    const errors = await validateManifestAt(tmp);
    has(errors, /dans data\/ mais absent de manifest\.json \(volume oublié \?\) : .*meals\/diner-9\.json/);
    has(errors, /foods\/cassé\.json/);
    await writeFile(join(tmp, 'manifest.json'), '{ pas du json');
    assert.match((await validateManifestAt(tmp))[0], /^data\/manifest\.json : /);
  } finally { await rm(tmp, { recursive: true, force: true }); }
});
