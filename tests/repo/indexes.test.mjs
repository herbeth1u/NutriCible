// tests/repo/indexes.test.mjs — règle n° 3 : un dossier de domaine de plus de trois fichiers a un README.md d'index,
// court, qui cite chaque fichier et sous-dossier et ne cite rien d'absent. Procédure : docs/organisation-du-code.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MAX_LINES = 40;
const SKIPPED = new Set(['.git', 'node_modules', 'vendor', '.github']);
// Pas d'index imposé : la racine, src/ et data/ (décrits par docs/architecture.md et docs/modele-de-donnees.md)
// et les dossiers de tests (ils suivent les noms des modules). Un README.md présent y est tout de même vérifié.
const NO_INDEX_REQUIRED = (dir) => dir === '' || dir === 'src' || dir === 'data' || dir === 'tests' || dir.startsWith('tests/');
// Nom cité dans une puce d'index : un fichier (avec extension) ou un sous-dossier (avec « / »).
const ENTRY = /^[\w.-]+(?:\.(?:js|mjs|json|css|md)|\/)$/;

/** Noms cités par les puces « - `nom` : rôle » d'un index. */
export function citedNames(markdown) {
  return [...markdown.matchAll(/^- `([^`\s]+)`/gm)].map((m) => m[1]).filter((n) => ENTRY.test(n));
}

/** Problèmes d'un dossier : `files` et `dirs` sont ses entrées directes, `readme` le texte de son README.md (ou null). */
export function indexProblems(dir, files, dirs, readme) {
  const name = `${dir}/`;
  const content = files.filter((f) => f !== 'README.md');
  if (readme === null) {
    return !NO_INDEX_REQUIRED(dir) && files.length > 3 ? [`\`${name}\` contient ${files.length} fichiers mais pas de \`README.md\` : ajoute un index (une ligne par fichier : rôle et exports principaux)`] : [];
  }
  const problems = [];
  const lines = readme.replace(/\n$/, '').split('\n').length;
  if (lines > MAX_LINES) problems.push(`\`${name}README.md\` fait ${lines} lignes (${MAX_LINES} au plus) : une ligne par fichier, le détail va dans \`docs/\``);
  const cited = new Set(citedNames(readme));
  const present = new Set([...content, ...dirs.map((d) => `${d}/`)]);
  for (const entry of [...present].sort()) if (!cited.has(entry)) problems.push(`\`${name}README.md\` ne cite pas \`${entry}\` : ajoute sa ligne à l'index`);
  for (const entry of [...cited].sort()) if (!present.has(entry)) problems.push(`\`${name}README.md\` cite \`${entry}\`, qui n'existe pas dans le dossier : retire ou corrige sa ligne`);
  return problems;
}

async function allFolders(dir = '', out = []) {
  const entries = await readdir(join(ROOT, dir), { withFileTypes: true });
  const files = entries.filter((e) => e.isFile()).map((e) => e.name).sort();
  const dirs = entries.filter((e) => e.isDirectory() && !SKIPPED.has(e.name)).map((e) => e.name).sort();
  out.push({ dir, files, dirs });
  for (const d of dirs) await allFolders(dir ? `${dir}/${d}` : d, out);
  return out;
}

test('index de dossier : chaque dossier de domaine a un README.md court, complet et sans entrée fantôme', async () => {
  const errors = [];
  let checked = 0;
  for (const { dir, files, dirs } of await allFolders()) {
    if (dir === '') continue; // le README.md de la racine est la présentation du projet, pas un index
    const readme = files.includes('README.md') ? await readFile(join(ROOT, dir, 'README.md'), 'utf8') : null;
    if (readme !== null) checked++;
    errors.push(...indexProblems(dir, files, dirs, readme));
  }
  assert.ok(checked > 0, 'aucun index trouvé : le test ne contrôle plus rien');
  assert.ok(errors.length === 0, `\n${errors.join('\n')}`);
});

test('index de dossier : le contrôle repère un index absent, trop long, incomplet ou fantôme', () => {
  const ok = '# a/\n\n- `x.js` : rôle.\n- `y.js` : rôle.\n- `sub/` : domaine ; index : `a/sub/README.md`.\n';
  assert.deepEqual(indexProblems('a', ['README.md', 'x.js', 'y.js'], ['sub'], ok), []);
  assert.match(indexProblems('a', ['README.md', 'x.js', 'y.js'], ['sub'], ok.replace('- `y.js` : rôle.\n', ''))[0], /ne cite pas `y\.js`/);
  assert.match(indexProblems('a', ['README.md', 'x.js', 'y.js'], [], ok)[0], /cite `sub\/`, qui n'existe pas/);
  assert.match(indexProblems('a', ['README.md', 'x.js', 'y.js'], ['sub'], `${ok}${'ligne\n'.repeat(40)}`)[0], /45 lignes/);
  assert.match(indexProblems('a', ['a.js', 'b.js', 'c.js', 'd.js'], [], null)[0], /pas de `README\.md`/);
  assert.deepEqual(indexProblems('a', ['a.js', 'b.js', 'c.js'], [], null), []); // trois fichiers : pas d'index imposé
  assert.deepEqual(indexProblems('tests/calc', ['a.mjs', 'b.mjs', 'c.mjs', 'd.mjs'], [], null), []); // dossiers de tests exemptés
  assert.deepEqual(citedNames('- `a.js` : x\n- `npm test` : y\n- `exportName` : z\n- `d/` : w'), ['a.js', 'd/']);
});
