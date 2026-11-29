// tests/repo/imports.test.mjs — tous les modules de src/ s'importent, et leurs imports statiques ne forment aucun cycle.
// Remplace en partie l'absence de test d'interface : un chemin cassé ou un nom non exporté échoue ici.
// Procédure : docs/organisation-du-code.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, access } from 'node:fs/promises';
import { dirname, join, relative, posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const exists = (p) => access(join(ROOT, p)).then(() => true, () => false);

// Modules de src/ qu'on ne peut pas importer sous Node. Toute entrée est justifiée ici et signalée dans la PR.
// Leurs imports relatifs sont tout de même vérifiés (le fichier visé doit exister).
const NOT_IMPORTABLE = new Map([
  ['src/main.js', "point d'entrée : charge les données par fetch puis monte l'application dans le DOM (`document`)"],
]);

// Cycles d'import déjà présents et tolérés : un tableau de chemins par cycle (ordre libre). Aucun à ce jour.
// Une entrée dont le cycle a disparu fait échouer le test : retire-la.
const TOLERATED_CYCLES = [];

async function walk(dir, exts, out = []) {
  for (const e of await readdir(join(ROOT, dir), { withFileTypes: true })) {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) await walk(p, exts, out);
    else if (e.isFile() && exts.some((x) => p.endsWith(x))) out.push(p);
  }
  return out.sort();
}

/** Imports statiques relatifs d'un module : `import … from`, `export … from`, `import 'x'`. */
function relativeImports(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const clause = '(?:\\*(?:\\s+as\\s+\\w+)?|\\{[^}]*\\}|\\w+(?:\\s*,\\s*(?:\\*\\s+as\\s+\\w+|\\{[^}]*\\}))?)';
  const found = [];
  for (const re of [new RegExp(`^\\s*(?:import|export)\\s+${clause}\\s+from\\s*['"]([^'"]+)['"]`, 'gm'), /^\s*import\s*['"]([^'"]+)['"]/gm]) {
    for (const m of code.matchAll(re)) if (m[1].startsWith('.')) found.push(m[1]);
  }
  return found;
}

test('src/ : chaque module s\'importe sous Node (chemins et noms exportés valides)', async (t) => {
  const files = await walk('src', ['.js']);
  assert.ok(files.length > 0, 'aucun module trouvé dans src/');
  for (const f of files) {
    if (NOT_IMPORTABLE.has(f)) {
      await t.test(`${f} (exception : ${NOT_IMPORTABLE.get(f)})`, async () => {
        for (const spec of relativeImports(await readFile(join(ROOT, f), 'utf8'))) {
          const target = posix.join(posix.dirname(f), spec);
          assert.ok(await exists(target), `${f} : import « ${spec} » vers un fichier absent (${target})`);
        }
      });
      continue;
    }
    await t.test(f, async () => {
      try {
        await import(pathToFileURL(join(ROOT, f)).href);
      } catch (e) {
        assert.fail(`${f} : import impossible : ${e.message.split('\n')[0]}`);
      }
    });
  }
});

/** Graphe des imports statiques entre modules de src/ et de scripts/ (modules extérieurs ignorés). */
async function importGraph() {
  const files = [...(await walk('src', ['.js'])), ...(await walk('scripts', ['.js', '.mjs']))];
  const known = new Set(files);
  const graph = new Map();
  for (const f of files) {
    const deps = new Set();
    for (const spec of relativeImports(await readFile(join(ROOT, f), 'utf8'))) {
      const target = posix.join(posix.dirname(f), spec);
      if (known.has(target)) deps.add(target);
    }
    graph.set(f, [...deps].sort());
  }
  return graph;
}

/** Composantes fortement connexes de plus d'un module, ou d'un module qui s'importe lui-même (Tarjan). */
function cyclicGroups(graph) {
  let counter = 0;
  const index = new Map();
  const low = new Map();
  const onStack = new Set();
  const stack = [];
  const groups = [];
  const visit = (v) => {
    index.set(v, counter);
    low.set(v, counter++);
    stack.push(v);
    onStack.add(v);
    for (const w of graph.get(v)) {
      if (!index.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v), low.get(w)));
      } else if (onStack.has(w)) low.set(v, Math.min(low.get(v), index.get(w)));
    }
    if (low.get(v) === index.get(v)) {
      const group = [];
      let w;
      do {
        w = stack.pop();
        onStack.delete(w);
        group.push(w);
      } while (w !== v);
      if (group.length > 1 || graph.get(v).includes(v)) groups.push(group.sort());
    }
  };
  for (const v of graph.keys()) if (!index.has(v)) visit(v);
  return groups;
}

/** Un chemin d'import qui boucle, pour que le message montre le cycle et pas seulement ses membres. */
function loopPath(graph, group) {
  const inGroup = new Set(group);
  const start = group[0];
  const prev = new Map([[start, null]]);
  const queue = [start];
  while (queue.length) {
    const v = queue.shift();
    for (const w of graph.get(v)) {
      if (!inGroup.has(w)) continue;
      if (w === start) {
        const path = [];
        for (let x = v; x !== null; x = prev.get(x)) path.unshift(x);
        return [...path, start].join(' → ');
      }
      if (!prev.has(w)) {
        prev.set(w, v);
        queue.push(w);
      }
    }
  }
  return group.join(', ');
}

test('src/ et scripts/ : aucun cycle d\'import statique, hors liste tolérée', async () => {
  const graph = await importGraph();
  const groups = cyclicGroups(graph);
  const tolerated = new Set(TOLERATED_CYCLES.map((c) => [...c].sort().join('|')));
  const errors = groups.filter((g) => !tolerated.has(g.join('|'))).map((g) => `cycle d'import : ${loopPath(graph, g)} (les sous-modules s'importent entre eux, jamais via une façade)`);
  const live = new Set(groups.map((g) => g.join('|')));
  for (const c of tolerated) if (!live.has(c)) errors.push(`cycle toléré disparu : ${c.split('|').join(', ')} : retire-le de TOLERATED_CYCLES dans ${relative(ROOT, fileURLToPath(import.meta.url))}`);
  assert.ok(errors.length === 0, `\n${errors.join('\n')}`);
});

test('détection de cycles : le détecteur trouve un cycle et ignore un graphe sans cycle', () => {
  const ok = new Map([['a.js', ['b.js']], ['b.js', ['c.js']], ['c.js', []]]);
  assert.deepEqual(cyclicGroups(ok), []);
  const cyc = new Map([['a.js', ['b.js']], ['b.js', ['c.js']], ['c.js', ['a.js']], ['d.js', ['d.js']], ['e.js', []]]);
  assert.deepEqual(cyclicGroups(cyc).sort(), [['a.js', 'b.js', 'c.js'], ['d.js']]);
  assert.equal(loopPath(cyc, ['a.js', 'b.js', 'c.js']), 'a.js → b.js → c.js → a.js');
  assert.deepEqual(relativeImports("import * as S from '../store.js';\nimport { a,\n b } from './x.js';\nexport * from './y.js';\nimport './z.js';\nimport V from 'node:fs';\n// import './no.js';\nexport const q = './no.js';"), ['../store.js', './x.js', './y.js', './z.js']);
});
