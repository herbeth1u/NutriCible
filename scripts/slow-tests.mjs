// scripts/slow-tests.mjs : durée de chaque fichier de test, lancé seul, et liste de ceux qui dépassent la limite (règle « tests lents », docs/organisation-du-code.md).
// Usage : npm run slow-tests [-- [--max=15] [--jobs=1] [fichier ou dossier ...]]. Sortie : code 1 si un fichier dépasse `--max` secondes.
// Entrées : les fichiers `*.test.mjs` de `tests/` (ou ceux qui sont donnés). `--jobs` : fichiers lancés en même temps (1 = durées fiables).
import { spawn } from 'node:child_process';
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (name, fallback) => Number(args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback);
const MAX = opt('max', 15);
const JOBS = Math.max(1, opt('jobs', 1));
const targets = args.filter((a) => !a.startsWith('--'));

async function testFiles(path) {
  if ((await stat(path)).isFile()) return [path];
  const out = [];
  for (const e of await readdir(path, { withFileTypes: true })) {
    if (e.isDirectory()) out.push(...(await testFiles(join(path, e.name))));
    else if (e.name.endsWith('.test.mjs')) out.push(join(path, e.name));
  }
  return out;
}

/** Durée (s) d'un fichier lancé seul. */
const timeOf = (file) => new Promise((resolve) => {
  const start = performance.now();
  spawn(process.execPath, ['--test', file], { stdio: 'ignore' }).on('close', (code) => resolve({ file, s: (performance.now() - start) / 1000, code }));
});

const files = (await Promise.all((targets.length ? targets : ['tests']).map(testFiles))).flat().sort();
const results = [];
let next = 0;
await Promise.all(Array.from({ length: Math.min(JOBS, files.length) }, async () => {
  while (next < files.length) results.push(await timeOf(files[next++]));
}));
results.sort((a, b) => b.s - a.s);
for (const r of results.slice(0, 15)) console.log(`${r.s.toFixed(1).padStart(6)} s  ${r.file}${r.code ? '  (ÉCHEC)' : ''}`);
const slow = results.filter((r) => r.s > MAX);
console.log(`${files.length} fichiers, total ${results.reduce((n, r) => n + r.s, 0).toFixed(0)} s, ${slow.length} au-dessus de ${MAX} s.`);
if (slow.length) console.log(`À découper (docs/organisation-du-code.md, « Tests lents ») : ${slow.map((r) => r.file).join(', ')}`);
process.exit(slow.length || results.some((r) => r.code) ? 1 : 0);
