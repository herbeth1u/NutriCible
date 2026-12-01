// tests/repo/vocabulary.test.mjs : plus de catégorie de journée ni de sortie dans l'interface (spécification, section Écrans, Vocabulaire).
// Un jour porte un nombre de calories actives. Contrôle les textes de `src/components/`, de `src/activity.js` et du README.md racine ;
// et les repas du recueil : leur nom (clé d'export Notion, renommé une fois pour toutes) et leurs textes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { world } from '../helpers.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FORBIDDEN = /sortie (courte|moyenne|longue)|jour de repos|journée de repos|\bveille\b|\blendemain\b/i;

async function jsFiles(dir) {
  const out = [];
  for (const e of await readdir(join(ROOT, dir), { withFileTypes: true })) {
    if (e.isDirectory()) out.push(...(await jsFiles(`${dir}/${e.name}`)));
    else if (e.name.endsWith('.js')) out.push(`${dir}/${e.name}`);
  }
  return out;
}

/** Lignes d'un texte qui contiennent un terme interdit : [fichier:ligne, ligne]. */
export function forbiddenLines(file, text) {
  return text.split('\n').map((l, i) => [`${file}:${i + 1}`, l]).filter(([, l]) => FORBIDDEN.test(l));
}

test('vocabulaire : aucun terme de catégorie de journée ou de sortie dans les composants, activity.js et le README', async () => {
  const files = [...(await jsFiles('src/components')), 'src/activity.js', 'README.md'];
  const hits = [];
  for (const f of files) hits.push(...forbiddenLines(f, await readFile(join(ROOT, f), 'utf8')));
  assert.deepEqual(hits.map(([where, line]) => `${where} : ${line.trim().slice(0, 120)}`), [], 'remplace par un nombre de calories actives');
});

test('vocabulaire : le contrôle repère chacun des termes interdits', () => {
  for (const bad of ['Sortie courte', 'une sortie moyenne', 'sortie longue 3 h', 'Jour de repos', 'la veille', 'le lendemain']) assert.equal(forbiddenLines('x', bad).length, 1, bad);
  for (const ok of ['Calories actives : 375 kcal', 'dépense de repos', 'veilleuse', 'jour qui précède une grosse sortie']) assert.equal(forbiddenLines('x', ok).length, 0, ok);
});

test('vocabulaire : aucun repas du recueil ne porte un type de sortie ou de journée dans son nom ni dans ses textes', async () => {
  const { meals } = await world();
  const hits = [];
  for (const m of meals) {
    if (FORBIDDEN.test(m.name)) hits.push(`${m.id} : nom « ${m.name} »`);
    for (const k of ['prep', 'variant', 'note']) if (typeof m[k] === 'string' && /sortie (courte|moyenne|longue)/i.test(m[k])) hits.push(`${m.id} : ${k}`);
  }
  assert.deepEqual(hits, []);
});
