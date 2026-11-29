// src/data-loader.js : assemble data/manifest.json et les fichiers qu'il liste, dans la forme { foods, internal, meals, days, config }.
// Entrées : le manifeste et readJson(chemin relatif à data/), fourni par le navigateur (fetch) ou par Node (readFile).
// Sorties : les cinq blocs de données, avec les volumes concaténés dans l'ordre du manifeste.

export const MANIFEST_FILE = 'manifest.json';

/** Lit un fichier de data/ ; toute erreur est rattachée au fichier. */
async function read(readJson, file) {
  try { return await readJson(file); } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(msg.includes(file) ? msg : `data/${file} : ${msg}`);
  }
}

/** Concatène les volumes d'une liste du manifeste (`foods` ou `meals`) dans l'enveloppe { schemaVersion, [key]: [...] }. */
function concat(key, entries, volumes) {
  const items = [];
  let schemaVersion;
  entries.forEach((e, i) => {
    const v = volumes[i];
    if (!v || !Array.isArray(v[key])) throw new Error(`data/${e.file} : tableau « ${key} » attendu`);
    schemaVersion ??= v.schemaVersion;
    if (v.schemaVersion !== schemaVersion) throw new Error(`data/${e.file} : schemaVersion ${v.schemaVersion} (${schemaVersion} attendu)`);
    for (const it of v[key]) items.push(it);
  });
  return { schemaVersion, [key]: items };
}

/** Assemble les données à partir du manifeste déjà lu ; les fichiers sont chargés en parallèle. */
export async function assembleData(manifest, readJson) {
  for (const k of ['config', 'days', 'internal']) if (typeof manifest?.[k] !== 'string') throw new Error(`data/${MANIFEST_FILE} : « ${k} » (nom de fichier) attendu`);
  for (const k of ['foods', 'meals']) if (!Array.isArray(manifest[k]) || manifest[k].some((e) => typeof e?.file !== 'string')) throw new Error(`data/${MANIFEST_FILE} : « ${k} » (liste de { file }) attendu`);
  const [config, days, internal, foodVols, mealVols] = await Promise.all([
    read(readJson, manifest.config), read(readJson, manifest.days), read(readJson, manifest.internal),
    Promise.all(manifest.foods.map((e) => read(readJson, e.file))), Promise.all(manifest.meals.map((e) => read(readJson, e.file))),
  ]);
  return { foods: concat('foods', manifest.foods, foodVols), internal, meals: concat('meals', manifest.meals, mealVols), days, config };
}

/** Lit le manifeste puis assemble les données. */
export async function loadAssembled(readJson) {
  return assembleData(await read(readJson, MANIFEST_FILE), readJson);
}
