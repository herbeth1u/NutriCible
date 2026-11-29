// tests/repo/facades.test.mjs — règle n° 4 : une façade ne contient que des réexports depuis son propre dossier,
// et les sous-modules ne passent jamais par elle. Procédure : docs/organisation-du-code.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// Chaque façade `src/<nom>.js` réexporte uniquement depuis `./<nom>/…`.
const FACADES = ['planner', 'store', 'calc', 'backup'];

const stripComments = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** Ce qui reste d'une façade sans ses commentaires, hors réexports `export * from` ou `export { … } from` de `./<name>/…` : vide si elle est mince. */
export function nonFacadeCode(source, name) {
  const reexport = new RegExp(`^\\s*export\\s+(?:\\*|\\{[^}]*\\})\\s+from\\s*'\\./${name}/[\\w./-]+\\.js'\\s*;?`, 'gm');
  return stripComments(source).replace(reexport, '').trim();
}

/** Lignes d'un sous-module qui importent sa façade (`../<name>.js`). */
export function importsOfFacade(source, name) {
  return stripComments(source).split('\n').filter((l) => new RegExp(`from\\s*['"]\\.\\./${name}\\.js['"]|import\\s*['"]\\.\\./${name}\\.js['"]`).test(l));
}

for (const name of FACADES) {
  test(`façade src/${name}.js : uniquement des réexports depuis ./${name}/, aucune logique`, async () => {
    const rest = nonFacadeCode(await readFile(join(ROOT, 'src', `${name}.js`), 'utf8'), name);
    assert.equal(rest, '', `src/${name}.js contient autre chose que des réexports depuis ./${name}/ : déplace ce code dans un module de src/${name}/ (voir docs/organisation-du-code.md, règle 4). Reste :\n${rest.slice(0, 300)}`);
  });

  test(`sous-modules de src/${name}/ : aucun n'importe la façade src/${name}.js`, async () => {
    const errors = [];
    for (const f of (await readdir(join(ROOT, 'src', name))).filter((n) => n.endsWith('.js'))) {
      for (const line of importsOfFacade(await readFile(join(ROOT, 'src', name, f), 'utf8'), name)) errors.push(`src/${name}/${f} importe la façade (« ${line.trim()} ») : importe le sous-module voulu directement`);
    }
    assert.ok(errors.length === 0, `\n${errors.join('\n')}`);
  });
}

test('façades : le contrôle repère de la logique, un réexport hors dossier et un import de la façade', () => {
  const ok = "// en-tête\nexport * from './calc/macros.js';\nexport {\n  a, b,\n} from './calc/format.js';\n";
  assert.equal(nonFacadeCode(ok, 'calc'), '');
  assert.match(nonFacadeCode(`${ok}export const x = 1;`, 'calc'), /export const x/);
  assert.match(nonFacadeCode(`${ok}export function f() {}`, 'calc'), /function f/);
  assert.match(nonFacadeCode(`${ok}import { a } from './calc/format.js';`, 'calc'), /import/);
  assert.match(nonFacadeCode("export * from './store/state.js';", 'calc'), /store\/state/);
  assert.match(nonFacadeCode("export * as ns from './calc/macros.js';", 'calc'), /as ns/);
  assert.deepEqual(importsOfFacade("import * as C from '../calc.js';\nimport { m } from './macros.js';\n// import '../calc.js';", 'calc'), ["import * as C from '../calc.js';"]);
});
