// tests/repo/docs-paths.test.mjs : chaque chemin src/, data/, docs/, tests/ ou scripts/ cité dans la documentation existe.
// Documentation contrôlée : CLAUDE.md, README.md et docs/**/*.md. Règle : docs/organisation-du-code.md, règle n° 7.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const exists = (p) => access(join(ROOT, p)).then(() => true, () => false);
const TOP = /^(src|data|docs|tests|scripts)\//;
// Un chemin avec un joker ou un gabarit (<catégorie>, *, …) n'est pas un chemin réel : il n'est pas contrôlé.
const PATTERN = /[<>*…{}|]/;

async function docFiles() {
  const out = ['CLAUDE.md', 'README.md'];
  async function walk(dir) {
    for (const e of await readdir(join(ROOT, dir), { withFileTypes: true })) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory()) await walk(p);
      else if (e.name.endsWith('.md')) out.push(p);
    }
  }
  await walk('docs');
  return out;
}

/** Chemins cités : entre accents graves dans le texte, et mots d'un bloc de code (arborescences). */
export function citedPaths(markdown) {
  const cited = new Set();
  const inline = markdown.replace(/```[\s\S]*?```/g, (block) => {
    for (const word of block.split(/\s+/)) {
      const w = word.replace(/^[("'`]+|[)"'`,;:.]+$/g, '');
      if (TOP.test(w) && !PATTERN.test(w)) cited.add(w);
    }
    return '';
  });
  for (const m of inline.matchAll(/`([^`\n]+)`/g)) {
    const span = m[1].trim();
    if (TOP.test(span) && !/\s/.test(span) && !PATTERN.test(span)) cited.add(span);
  }
  return [...cited];
}

test('documentation : les chemins cités dans CLAUDE.md, README.md et docs/ existent', async () => {
  const errors = [];
  let count = 0;
  for (const file of await docFiles()) {
    for (const path of citedPaths(await readFile(join(ROOT, file), 'utf8'))) {
      count++;
      if (!(await exists(path))) errors.push(`\`${file}\` cite \`${path}\`, qui n'existe pas : corrige la doc ou crée le fichier (voir docs/organisation-du-code.md, règle n° 7)`);
    }
  }
  assert.ok(count > 0, 'aucun chemin cité : le test ne contrôle plus rien');
  assert.ok(errors.length === 0, `\n${errors.join('\n')}`);
});

test('documentation : citedPaths lit les accents graves et les blocs de code, ignore les gabarits', () => {
  const md = ['Voir `src/calc.js` et `data/` ; pas `npm test` ni `tests/<sujet>.test.mjs` ni `docs/**/*.md`.', '```', 'src/store.js   état', 'scripts/          validate-data.mjs', '```'].join('\n');
  assert.deepEqual(citedPaths(md).sort(), ['data/', 'scripts/', 'src/calc.js', 'src/store.js']);
});
