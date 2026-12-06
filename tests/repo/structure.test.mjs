// tests/repo/structure.test.mjs — plafonds de taille des fichiers du dépôt : absolus, sans liste d'exceptions.
// Règle et procédure : docs/organisation-du-code.md. 1 Ko = 1 000 octets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, stat } from 'node:fs/promises';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DOC = '`docs/organisation-du-code.md`, section « Découper un fichier »';

// Exclus du contrôle : dépôt git, dépendances installées, Vue vendorisé, licence.
const SKIPPED_DIRS = new Set(['.git', 'node_modules']);
const SKIPPED_PATHS = new Set(['vendor', 'LICENSE']);

/** Cible (diagnostic) et plafond (échec) en octets, selon la famille du fichier. */
function limitsOf(path) {
  if (path === 'CLAUDE.md') return { target: 12000, ceiling: 20000 };
  if (posix.basename(path) === 'README.md' || (path.startsWith('docs/') && path.endsWith('.md'))) return { target: 15000, ceiling: 30000 };
  return { target: 15000, ceiling: 30000 };
}

const ko = (bytes) => (bytes / 1000).toFixed(1).replace('.', ',');
const kb = (bytes) => String(bytes / 1000).replace('.', ',');

async function walk(dir = '', out = []) {
  for (const e of await readdir(join(ROOT, dir), { withFileTypes: true })) {
    const p = dir ? `${dir}/${e.name}` : e.name;
    if (SKIPPED_PATHS.has(p) || (e.isDirectory() && SKIPPED_DIRS.has(e.name))) continue;
    if (e.isDirectory()) await walk(p, out);
    else if (e.isFile()) out.push({ path: p, size: (await stat(join(ROOT, p))).size });
  }
  return out;
}

test('plafonds de taille : aucun fichier ne dépasse son plafond', async () => {
  const errors = [];
  for (const { path, size } of await walk()) {
    const { ceiling } = limitsOf(path);
    if (size > ceiling) errors.push(`\`${path}\` pèse ${ko(size)} Ko (plafond ${kb(ceiling)}) : découpe-le par responsabilité, voir ${DOC}`);
  }
  assert.ok(errors.length === 0, `\n${errors.join('\n')}`);
});

test('cibles de taille : simple diagnostic, jamais un échec', async (t) => {
  for (const { path, size } of await walk()) {
    const { target, ceiling } = limitsOf(path);
    if (size > target && size <= ceiling) t.diagnostic(`${path} : ${ko(size)} Ko, au-dessus de la cible de ${kb(target)} Ko (plafond ${kb(ceiling)})`);
  }
});
