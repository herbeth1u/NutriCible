// tests/repo/structure.test.mjs — plafonds de taille des fichiers du dépôt et cliquet de migration.
// Règle et procédure : docs/organisation-du-code.md. 1 Ko = 1 000 octets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BASELINE = 'tests/repo/size-baseline.json';
const DOC = '`docs/organisation-du-code.md`, section « Découper un fichier »';

// Exclus du contrôle : dépôt git, dépendances installées, Vue vendorisé, licence.
const SKIPPED_DIRS = new Set(['.git', 'node_modules']);
const SKIPPED_PATHS = new Set(['vendor', 'LICENSE']);

/** Cible (diagnostic) et plafond (échec) en octets, selon la famille du fichier. */
function limitsOf(path) {
  if (path === 'CLAUDE.md') return { target: 6000, ceiling: 8000 };
  if (posix.basename(path) === 'README.md' || (path.startsWith('docs/') && path.endsWith('.md'))) return { target: 8000, ceiling: 12000 };
  return { target: 12000, ceiling: 15000 };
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

async function baseline() {
  const b = JSON.parse(await readFile(join(ROOT, BASELINE), 'utf8'));
  assert.ok(b && typeof b === 'object' && !Array.isArray(b), `${BASELINE} : un objet { chemin: taille en octets } est attendu`);
  for (const [p, n] of Object.entries(b)) assert.ok(Number.isInteger(n) && n > 0, `${BASELINE} : taille invalide pour ${p}`);
  return b;
}

test('plafonds de taille : aucun fichier hors liste ne dépasse son plafond', async () => {
  const listed = await baseline();
  const errors = [];
  for (const { path, size } of await walk()) {
    const { ceiling } = limitsOf(path);
    if (size > ceiling && !(path in listed)) errors.push(`\`${path}\` pèse ${ko(size)} Ko (plafond ${kb(ceiling)}) : découpe-le par responsabilité, voir ${DOC}`);
  }
  assert.ok(errors.length === 0, `\n${errors.join('\n')}`);
});

test('cliquet : un fichier de size-baseline.json ne grossit pas, existe encore et reste hors plafond', async () => {
  const listed = await baseline();
  const sizes = new Map((await walk()).map((f) => [f.path, f.size]));
  const errors = [];
  for (const [path, noted] of Object.entries(listed)) {
    const size = sizes.get(path);
    if (size === undefined) errors.push(`\`${path}\` figure dans ${BASELINE} mais n'existe plus : retire-le de la liste`);
    else if (size <= limitsOf(path).ceiling) errors.push(`\`${path}\` repasse sous son plafond (${ko(size)} Ko, plafond ${kb(limitsOf(path).ceiling)}) : retire-le de ${BASELINE}`);
    else if (size > noted) errors.push(`\`${path}\` grossit : ${noted} octets notés dans ${BASELINE}, ${size} aujourd'hui (${ko(size)} Ko, plafond ${kb(limitsOf(path).ceiling)}) : découpe-le plutôt que de l'allonger, voir ${DOC}`);
  }
  assert.ok(errors.length === 0, `\n${errors.join('\n')}`);
});

test('cibles de taille : simple diagnostic, jamais un échec', async (t) => {
  const listed = await baseline();
  for (const { path, size } of await walk()) {
    const { target, ceiling } = limitsOf(path);
    if (size > target && size <= ceiling && !(path in listed)) t.diagnostic(`${path} : ${ko(size)} Ko, au-dessus de la cible de ${kb(target)} Ko (plafond ${kb(ceiling)})`);
  }
});
