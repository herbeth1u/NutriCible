// tests/data/manifest.test.mjs : manifeste de data/ (fichiers, catégories, identifiants, taille des volumes) et chargeur src/data-loader.js.
// Règle et procédure : docs/organisation-du-code.md, section « Volumes de données ».
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assembleData, loadAssembled, MANIFEST_FILE } from '../../src/data-loader.js';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data');
const VOLUME_MAX = 12000; // au-delà : ouvrir le volume suivant de la catégorie
const readJson = async (file) => JSON.parse(await readFile(join(DATA, file), 'utf8'));

async function jsonFiles(dir = '', out = []) {
  for (const e of await readdir(join(DATA, dir), { withFileTypes: true })) {
    const p = dir ? `${dir}/${e.name}` : e.name;
    if (e.isDirectory()) await jsonFiles(p, out);
    else if (e.name.endsWith('.json')) out.push(p);
  }
  return out;
}

const manifest = await readJson(MANIFEST_FILE);
const volumes = [
  ...manifest.foods.map((e) => ({ ...e, key: 'foods', group: e.type })),
  ...manifest.meals.map((e) => ({ ...e, key: 'meals', group: e.category })),
];
const listed = [manifest.config, manifest.days, manifest.internal, ...volumes.map((v) => v.file)];

test('manifeste : chaque fichier JSON de data/ est listé, et chaque fichier listé existe, une seule fois', async () => {
  assert.equal(new Set(listed).size, listed.length, `fichier listé deux fois : ${listed.filter((f, i) => listed.indexOf(f) !== i).join(', ')}`);
  const onDisk = (await jsonFiles()).filter((f) => f !== MANIFEST_FILE);
  const missing = listed.filter((f) => !onDisk.includes(f));
  const unlisted = onDisk.filter((f) => !listed.includes(f));
  assert.deepEqual(missing, [], `listé dans ${MANIFEST_FILE} mais absent de data/ : ${missing.join(', ')}`);
  assert.deepEqual(unlisted, [], `dans data/ mais absent de ${MANIFEST_FILE} (volume oublié ?) : ${unlisted.join(', ')}`);
});

test('manifeste : chaque repas est rangé dans un volume de sa catégorie, chaque aliment dans un volume de son type', async () => {
  const errors = [];
  for (const v of volumes) {
    const field = v.key === 'meals' ? 'category' : 'type';
    const data = await readJson(v.file);
    assert.equal(data.schemaVersion, 1, `${v.file} : schemaVersion 1 attendu`);
    assert.ok(Array.isArray(data[v.key]) && data[v.key].length > 0, `${v.file} : tableau « ${v.key} » non vide attendu`);
    for (const item of data[v.key]) if (item[field] !== v.group) errors.push(`${v.file} : « ${item.id} » a ${field} « ${item[field]} », le manifeste attend « ${v.group} »`);
  }
  assert.deepEqual(errors, []);
});

test('manifeste : aucun identifiant de repas ou d\'aliment en double entre les volumes', async () => {
  for (const key of ['foods', 'meals']) {
    const ids = [];
    for (const v of volumes.filter((x) => x.key === key)) for (const item of (await readJson(v.file))[key]) ids.push(`${item.id} (${v.file})`);
    const seen = new Map();
    const dups = [];
    for (const s of ids) { const id = s.split(' ')[0]; if (seen.has(id)) dups.push(`${id} : ${seen.get(id)} et ${s.split(' ')[1]}`); else seen.set(id, s.split(' ')[1]); }
    assert.deepEqual(dups, [], `identifiant en double (${key})`);
  }
});

test('manifeste : un volume pèse 12 Ko au plus ; au-delà, ouvrir le volume suivant de la catégorie', async () => {
  const errors = [];
  for (const v of volumes) {
    const size = Buffer.byteLength(await readFile(join(DATA, v.file), 'utf8'));
    if (size > VOLUME_MAX) errors.push(`\`data/${v.file}\` pèse ${(size / 1000).toFixed(1).replace('.', ',')} Ko (12 max) : crée le volume suivant de « ${v.group} » et inscris-le dans ${MANIFEST_FILE}, voir docs/organisation-du-code.md`);
  }
  assert.deepEqual(errors, []);
});

test('manifeste : les volumes de repas s\'appellent <catégorie>-<n>.json, numérotés de 1, et se suivent dans le manifeste', () => {
  const byCat = new Map();
  manifest.meals.forEach((e, i) => { if (!byCat.has(e.category)) byCat.set(e.category, []); byCat.get(e.category).push({ ...e, i }); });
  for (const [cat, list] of byCat) {
    const bases = new Set(list.map((e) => e.file.replace(/^meals\/(.+)-\d+\.json$/, '$1')));
    assert.equal(bases.size, 1, `« ${cat} » : un seul nom de base attendu, ${[...bases].join(', ')}`);
    list.forEach((e, k) => {
      assert.match(e.file, /^meals\/[a-z0-9-]+-\d+\.json$/, `${e.file} : nom attendu <catégorie>-<n>.json`);
      assert.ok(e.file.endsWith(`-${k + 1}.json`), `${e.file} : numéro ${k + 1} attendu`);
      assert.equal(e.i, list[0].i + k, `« ${cat} » : ses volumes doivent se suivre dans le manifeste (l'ordre des tirages en dépend)`);
    });
  }
});

test('index de dossier : data/foods/ et data/meals/ ont un README.md d\'au plus 40 lignes qui cite chaque fichier, et seulement eux', async () => {
  for (const dir of ['foods', 'meals']) {
    const readme = await readFile(join(DATA, dir, 'README.md'), 'utf8');
    assert.ok(readme.trimEnd().split('\n').length <= 40, `data/${dir}/README.md : 40 lignes au plus`);
    const files = volumes.map((v) => v.file).filter((f) => f.startsWith(`${dir}/`)).map((f) => f.slice(dir.length + 1));
    const cited = [...readme.matchAll(/`([a-z0-9-]+\.json)`/g)].map((m) => m[1]);
    assert.deepEqual(files.filter((f) => !cited.includes(f)), [], `data/${dir}/README.md oublie un fichier`);
    assert.deepEqual(cited.filter((f) => !files.includes(f)), [], `data/${dir}/README.md cite un fichier qui n'existe pas`);
  }
});

// ------------------------------------------------------------------ chargeur

const fake = (files) => async (f) => { if (!(f in files)) throw new Error('HTTP 404'); return structuredClone(files[f]); };
const small = {
  'manifest.json': { schemaVersion: 1, config: 'c.json', days: 'd.json', internal: 'i.json', foods: [{ file: 'foods/a.json', type: 'A' }, { file: 'foods/b.json', type: 'B' }], meals: [{ file: 'meals/x-1.json', category: 'X' }, { file: 'meals/x-2.json', category: 'X' }] },
  'c.json': { cfg: 1 }, 'd.json': { days: [], week: [] }, 'i.json': { ingredients: [] },
  'foods/a.json': { schemaVersion: 1, foods: [{ id: 'a1' }, { id: 'a2' }] }, 'foods/b.json': { schemaVersion: 1, foods: [{ id: 'b1' }] },
  'meals/x-1.json': { schemaVersion: 1, meals: [{ id: 'm1' }, { id: 'm2' }] }, 'meals/x-2.json': { schemaVersion: 1, meals: [{ id: 'm3' }] },
};

test('chargeur : assemble la forme historique, volumes concaténés dans l\'ordre du manifeste', async () => {
  const d = await loadAssembled(fake(small));
  assert.deepEqual(Object.keys(d).sort(), ['config', 'days', 'foods', 'internal', 'meals']);
  assert.deepEqual(d.foods, { schemaVersion: 1, foods: [{ id: 'a1' }, { id: 'a2' }, { id: 'b1' }] });
  assert.deepEqual(d.meals.meals.map((m) => m.id), ['m1', 'm2', 'm3']);
  assert.deepEqual(d.config, { cfg: 1 });
  assert.deepEqual(d.internal, { ingredients: [] });
});

test('chargeur : assembleData prend le manifeste déjà lu et charge tous les fichiers en parallèle', async () => {
  let running = 0; let peak = 0;
  const readJson2 = async (f) => { running += 1; peak = Math.max(peak, running); await new Promise((r) => setTimeout(r, 5)); running -= 1; return fake(small)(f); };
  const d = await assembleData(small['manifest.json'], readJson2);
  assert.equal(d.meals.meals.length, 3);
  assert.equal(peak, 7, 'les 7 fichiers sont demandés en même temps');
});

test('chargeur : un fichier manquant ou illisible produit une erreur qui nomme le fichier', async () => {
  const without = (f) => { const o = { ...small }; delete o[f]; return o; };
  await assert.rejects(loadAssembled(fake(without('meals/x-2.json'))), /data\/meals\/x-2\.json : HTTP 404/);
  await assert.rejects(loadAssembled(fake(without('foods/a.json'))), /data\/foods\/a\.json/);
  await assert.rejects(loadAssembled(fake(without('manifest.json'))), /data\/manifest\.json/);
  await assert.rejects(loadAssembled(async (f) => { if (f === 'c.json') throw new SyntaxError('JSON invalide'); return fake(small)(f); }), /data\/c\.json : JSON invalide/);
});

test('chargeur : volume mal formé, schemaVersion différente ou manifeste incomplet sont refusés avec le nom du fichier', async () => {
  await assert.rejects(loadAssembled(fake({ ...small, 'meals/x-1.json': { schemaVersion: 1, repas: [] } })), /data\/meals\/x-1\.json : tableau « meals » attendu/);
  await assert.rejects(loadAssembled(fake({ ...small, 'foods/b.json': { schemaVersion: 2, foods: [] } })), /data\/foods\/b\.json : schemaVersion 2/);
  await assert.rejects(assembleData({ ...small['manifest.json'], meals: 'x' }, fake(small)), /« meals »/);
  await assert.rejects(assembleData({ ...small['manifest.json'], config: undefined }, fake(small)), /« config »/);
});

test('chargeur : sur les données du projet, la forme est celle d\'avant le découpage', async () => {
  const d = await loadAssembled(readJson);
  assert.equal(d.foods.schemaVersion, 1);
  assert.equal(d.meals.schemaVersion, 1);
  assert.ok(d.foods.foods.length > 0 && d.meals.meals.length > 0);
  assert.ok(Array.isArray(d.internal.ingredients) && Array.isArray(d.days.days) && Array.isArray(d.days.week));
});
