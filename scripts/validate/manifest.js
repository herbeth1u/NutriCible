// scripts/validate/manifest.js : manifeste data/manifest.json (fichiers listés, rangement des volumes, identifiants, tailles, noms).
// Entrées : le manifeste lu et l'inventaire des fichiers JSON de data/ ({ chemin relatif → { size, json } }).
// Sorties : validateManifest (pur), readDataFiles et validateManifestAt (lecture du disque), VOLUME_MAX.
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MANIFEST_FILE } from '../../src/data-loader.js';

export const VOLUME_MAX = 12000; // au-delà : ouvrir le volume suivant de la catégorie (docs/organisation-du-code.md)

/** Inventaire récursif des fichiers JSON de `dataDir` : { size en octets, json (ou error si illisible) }. */
export async function readDataFiles(dataDir, dir = '', out = new Map()) {
  for (const e of await readdir(join(dataDir, dir), { withFileTypes: true })) {
    const p = dir ? `${dir}/${e.name}` : e.name;
    if (e.isDirectory()) await readDataFiles(dataDir, p, out);
    else if (e.name.endsWith('.json')) {
      const text = await readFile(join(dataDir, p), 'utf8');
      try { out.set(p, { size: Buffer.byteLength(text), json: JSON.parse(text) }); } catch (err) { out.set(p, { size: Buffer.byteLength(text), error: err.message }); }
    }
  }
  return out;
}

const ko = (bytes) => (bytes / 1000).toFixed(1).replace('.', ',');

/** Erreurs du manifeste ; liste vide si tout est cohérent. `files` : inventaire de data/ (voir readDataFiles). */
export function validateManifest(manifest, files) {
  const errors = [];
  const err = (m) => errors.push(m);

  for (const k of ['config', 'days', 'internal']) if (typeof manifest?.[k] !== 'string') err(`${MANIFEST_FILE} : « ${k} » (nom de fichier) attendu`);
  for (const [key, field] of [['foods', 'type'], ['meals', 'category']]) {
    if (!Array.isArray(manifest?.[key])) { err(`${MANIFEST_FILE} : « ${key} » (liste de { file, ${field} }) attendu`); continue; }
    manifest[key].forEach((e, i) => {
      if (typeof e?.file !== 'string' || typeof e[field] !== 'string' || !e[field].trim()) err(`${MANIFEST_FILE} : ${key}[${i}] : { file, ${field} } attendu`);
    });
  }
  if (errors.length) return errors; // la suite lit ces champs

  const volumes = [
    ...manifest.foods.map((e) => ({ file: e.file, key: 'foods', field: 'type', group: e.type })),
    ...manifest.meals.map((e) => ({ file: e.file, key: 'meals', field: 'category', group: e.category })),
  ];
  const listed = [manifest.config, manifest.days, manifest.internal, ...volumes.map((v) => v.file)];

  // fichiers listés et fichiers présents
  const twice = [...new Set(listed.filter((f, i) => listed.indexOf(f) !== i))];
  if (twice.length) err(`fichier listé deux fois dans ${MANIFEST_FILE} : ${twice.join(', ')}`);
  const missing = listed.filter((f) => !files.has(f));
  if (missing.length) err(`listé dans ${MANIFEST_FILE} mais absent de data/ : ${missing.join(', ')}`);
  const unlisted = [...files.keys()].filter((f) => f !== MANIFEST_FILE && !listed.includes(f));
  if (unlisted.length) err(`dans data/ mais absent de ${MANIFEST_FILE} (volume oublié ?) : ${unlisted.join(', ')}`);

  // contenu de chaque volume : enveloppe, rangement, taille
  const seen = { foods: new Map(), meals: new Map() };
  for (const v of volumes) {
    const f = files.get(v.file);
    if (!f) continue; // déjà signalé
    if (f.error) { err(`data/${v.file} : JSON illisible (${f.error})`); continue; }
    if (f.json?.schemaVersion !== 1) err(`${v.file} : schemaVersion 1 attendu`);
    if (!Array.isArray(f.json?.[v.key]) || !f.json[v.key].length) { err(`${v.file} : tableau « ${v.key} » non vide attendu`); continue; }
    for (const item of f.json[v.key]) {
      if (item[v.field] !== v.group) err(`${v.file} : « ${item.id} » a ${v.field} « ${item[v.field]} », le manifeste attend « ${v.group} »`);
      if (seen[v.key].has(item.id)) err(`identifiant en double (${v.key}) : « ${item.id} » dans ${seen[v.key].get(item.id)} et ${v.file}`);
      else seen[v.key].set(item.id, v.file);
    }
    if (f.size > VOLUME_MAX) err(`\`data/${v.file}\` pèse ${ko(f.size)} Ko (12 max) : crée le volume suivant de « ${v.group} » et inscris-le dans ${MANIFEST_FILE}, voir docs/organisation-du-code.md`);
  }

  // volumes de repas : <catégorie>-<n>.json, numérotés de 1, consécutifs dans le manifeste (l'ordre des tirages en dépend)
  const byCat = new Map();
  manifest.meals.forEach((e, i) => { if (!byCat.has(e.category)) byCat.set(e.category, []); byCat.get(e.category).push({ file: e.file, i }); });
  for (const [cat, list] of byCat) {
    const bases = new Set(list.map((e) => e.file.replace(/^meals\/(.+)-\d+\.json$/, '$1')));
    if (bases.size > 1) err(`« ${cat} » : un seul nom de base attendu, ${[...bases].join(', ')}`);
    list.forEach((e, k) => {
      if (!/^meals\/[a-z0-9-]+-\d+\.json$/.test(e.file)) err(`${e.file} : nom attendu <catégorie>-<n>.json`);
      else if (!e.file.endsWith(`-${k + 1}.json`)) err(`${e.file} : numéro ${k + 1} attendu`);
      if (e.i !== list[0].i + k) err(`« ${cat} » : ses volumes doivent se suivre dans le manifeste (l'ordre des tirages en dépend)`);
    });
  }
  return errors;
}

/** Lit data/ et valide son manifeste. */
export async function validateManifestAt(dataDir) {
  const files = await readDataFiles(dataDir);
  const m = files.get(MANIFEST_FILE);
  if (!m || m.error) return [`data/${MANIFEST_FILE} : ${m ? m.error : 'fichier absent'}`];
  return validateManifest(m.json, files);
}
