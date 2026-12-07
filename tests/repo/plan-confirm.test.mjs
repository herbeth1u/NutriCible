// tests/repo/plan-confirm.test.mjs — l'interface n'écrase jamais la semaine sans confirmation : aucun composant n'appelle generatePlan( ni regeneratePlanDay( en direct ;
// les boutons du Planificateur passent par requestGenerate, requestReset et requestRegenerateDay, et la boîte confirmPlan est enregistrée.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const stripComments = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const DIRECT = /\b(?:generatePlan|regeneratePlanDay)\s*\(/;

async function walk(dir, out = []) {
  for (const e of await readdir(join(ROOT, dir), { withFileTypes: true })) {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) await walk(p, out);
    else if (e.name.endsWith('.js')) out.push(p);
  }
  return out.sort();
}

/** Fichiers qui contiennent un appel direct à `generatePlan(` ou `regeneratePlanDay(` (hors commentaires). */
export const directCalls = (files) => files.filter(([, source]) => DIRECT.test(stripComments(source))).map(([path]) => path);

test('aucun composant n\'appelle generatePlan( ni regeneratePlanDay( en direct', async () => {
  const files = await Promise.all((await walk('src/components')).map(async (p) => [p, await readFile(join(ROOT, p), 'utf8')]));
  assert.ok(files.length > 20, 'les composants sont bien lus');
  assert.deepEqual(directCalls(files), [], 'passe par S.requestGenerate, S.requestReset ou S.requestRegenerateDay (confirmation avant d\'écraser)');
});

test('le détecteur repère un appel direct, avec ou sans espace, et ignore les commentaires', () => {
  assert.deepEqual(directCalls([['a.js', 'S.generatePlan()'], ['b.js', 'S.generatePlan({ reset: true })'], ['c.js', 'S.regeneratePlanDay (d.index)'], ['d.js', '// S.generatePlan(\nS.requestGenerate()'], ['e.js', '/* regeneratePlanDay( */ S.requestRegenerateDay(1)']]), ['a.js', 'b.js', 'c.js']);
});

test('PlannerTab et PlannerDay appellent les demandes de confirmation ; la boîte confirmPlan est enregistrée dans App.js', async () => {
  const read = (p) => readFile(join(ROOT, p), 'utf8').then(stripComments);
  const tab = await read('src/components/planner/PlannerTab.js');
  const day = await read('src/components/planner/PlannerDay.js');
  const app = await read('src/components/App.js');
  assert.match(tab, /S\.requestGenerate\(\)/);
  assert.match(tab, /S\.requestReset\(\)/);
  assert.match(day, /S\.requestRegenerateDay\(d\.index\)/);
  assert.match(app, /confirmPlan:\s*ConfirmPlanDialog/);
});
