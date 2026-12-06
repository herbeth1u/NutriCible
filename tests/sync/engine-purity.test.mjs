// tests/sync/engine-purity.test.mjs — le moteur de synchronisation (lot 3) n'accède à rien d'ambiant : ni store, ni stockage, ni réseau, ni DOM, ni horloge, ni minuteur ; tout est injecté.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ENGINE = ['engine.js', 'cycle.js', 'limiter.js', 'messages.js', 'triggers.js'];
const FORBIDDEN = [
  [/from\s*['"][^'"]*\/(store|components|backup|day|week)[./]/, 'import du store, d\'un composant ou de l\'état'], [/from\s*['"][^'"]*vue(\.js)?['"]/, 'import de Vue'],
  [/from\s*['"][^'"]*providers\/github/, 'import direct de GitHub (le fournisseur est injecté)'],
  [/\bfetch\s*\(/, 'fetch'], [/\b(localStorage|sessionStorage|indexedDB)\b/, 'stockage du navigateur'],
  [/\b(document|window|navigator|location|globalThis|self)\b/, 'DOM ou global (l\'environnement est injecté : doc, win, nav)'],
  [/\b(setTimeout|setInterval|clearTimeout|clearInterval|requestAnimationFrame|queueMicrotask)\b/, 'minuteur (les minuteurs sont injectés)'],
  [/\bDate\.now\s*\(|\bperformance\.now\s*\(|\bnew Date\s*\(\s*\)/, 'horloge ambiante (le temps est injecté)'],
  [/\bconsole\./, 'console'], [/api\.github\.com|Authorization|Bearer/, 'GitHub (réservé à providers/github.js)'],
];
const code = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\/\/ .*$/gm, '');

test('moteur de synchronisation : aucun accès ambiant dans engine, cycle, limiter, messages et triggers', async () => {
  const hits = [];
  for (const file of ENGINE) {
    const source = code(await readFile(join(ROOT, 'src', 'sync', file), 'utf8'));
    for (const [pattern, what] of FORBIDDEN) if (pattern.test(source)) hits.push(`src/sync/${file} : ${what}`);
  }
  assert.deepEqual(hits, []);
});

test('moteur de synchronisation : le contrôle repère chaque motif interdit', () => {
  const bad = ["import { state } from '../store/state.js';", "import { createApp } from '../vue.js';", "import { createGithubProvider } from './providers/github.js';", 'await fetch(url)', 'localStorage.getItem(k)',
    'document.hidden', 'window.addEventListener(a, b)', 'setTimeout(f, 1)', 'clearInterval(id)', 'const t = Date.now();', 'const d = new Date();', 'console.log(x)'];
  for (const line of bad) assert.ok(FORBIDDEN.some(([pattern]) => pattern.test(code(line))), line);
  for (const ok of ['const at = new Date(retryAt);', 'env.doc.addEventListener(a, b);', 'timers.setTimer(f, 1);', '// document, window, fetch( : commentaire']) assert.ok(!FORBIDDEN.some(([pattern]) => pattern.test(code(ok))), ok);
});
