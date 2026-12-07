// tests/sync/purity.test.mjs — le noyau de synchronisation reste pur : ni store, ni DOM, ni réseau, ni stockage du navigateur (lot 1).
// À étendre quand un lot ajoute un module au noyau ; les modules réseau (providers/) et d'intégration n'en font pas partie.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CORE = ['config.js', 'hlc.js', 'records.js', 'merge.js', 'file.js', 'errors.js', 'codec.js', 'history.js', 'restore.js'];
const FORBIDDEN = [
  [/from\s*['"][^'"]*\/store[./]/, 'import du store'], [/from\s*['"][^'"]*\/components\//, 'import d\'un composant'], [/from\s*['"][^'"]*vue(\.js)?['"]/, 'import de Vue'],
  [/\bfetch\s*\(/, 'fetch'], [/\b(localStorage|sessionStorage|indexedDB)\b/, 'stockage du navigateur'], [/\b(document|window|navigator|location)\./, 'DOM'],
  [/\b(setTimeout|setInterval)\s*\(/, 'minuteur (le temps est injecté)'], [/api\.github\.com|Authorization|Bearer/, 'GitHub (réservé à providers/github.js)'],
];
const code = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\/\/ .*$/gm, '');

test('noyau de synchronisation : aucun import ni appel interdit dans src/sync/', async () => {
  const hits = [];
  for (const file of CORE) {
    const source = code(await readFile(join(ROOT, 'src', 'sync', file), 'utf8'));
    for (const [pattern, what] of FORBIDDEN) if (pattern.test(source)) hits.push(`src/sync/${file} : ${what}`);
  }
  assert.deepEqual(hits, []);
});

// Les fournisseurs (lot 2) parlent au réseau par un `fetch` injecté : ils n'importent ni store, ni composant, ni Vue, et n'ont ni stockage, ni DOM, ni console.
const PROVIDER_FORBIDDEN = [...FORBIDDEN.slice(0, 3), FORBIDDEN[4], FORBIDDEN[5], [/\bconsole\./, 'console (le jeton ne doit apparaître dans aucune sortie)']];

test('fournisseurs : aucun import ni appel interdit dans src/sync/providers/', async () => {
  const hits = [];
  for (const file of ['index.js', 'github.js']) {
    const source = code(await readFile(join(ROOT, 'src', 'sync', 'providers', file), 'utf8'));
    for (const [pattern, what] of PROVIDER_FORBIDDEN) if (pattern.test(source)) hits.push(`src/sync/providers/${file} : ${what}`);
  }
  assert.deepEqual(hits, []);
});

test('noyau de synchronisation : le contrôle repère chaque motif interdit', () => {
  const bad = ["import * as S from '../store.js';", "import x from '../store/state.js';", "import { createApp } from '../vue.js';", 'await fetch(url);', 'localStorage.getItem(k)', 'document.title', 'setTimeout(f, 1)', "const u = 'https://api.github.com/x';", 'headers.Authorization'];
  for (const line of bad) assert.ok(FORBIDDEN.some(([pattern]) => pattern.test(code(line))), line);
  for (const ok of ["import { fingerprint } from './records.js';", '// fetch( dans un commentaire', 'const storeId = 1; // pas de store']) assert.ok(!FORBIDDEN.some(([pattern]) => pattern.test(code(ok))), ok);
});
