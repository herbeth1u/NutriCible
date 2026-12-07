// tests/planner/confirm.test.mjs — confirmation avant d'écraser la semaine du Planificateur : requestGenerate, requestReset, requestRegenerateDay, confirmPlanAction et les textes de la boîte.
// Le store est importé avec un stockage factice ; chaque test repart d'une nouvelle instance du module. Aucun réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { confirmTexts, syncNote } from '../../src/components/planner/confirm-labels.js';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data');
const load = async (file) => JSON.parse(await readFile(join(DATA, file), 'utf8'));
const memory = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => (memory.has(k) ? memory.get(k) : null), setItem: (k, v) => { memory.set(k, String(v)); }, removeItem: (k) => { memory.delete(k); } },
});
const { nextTick } = await import('../../src/vue.js');
let instances = 0;
// Seule la façade est ré-évaluée par `?confirm=n` : `state` est partagé entre les tests. On laisse donc les observateurs du test précédent écrire,
// puis on vide le stockage avant `init`, et on ferme les boîtes qu'il a laissées ouvertes.
const boot = async () => {
  instances += 1;
  await nextTick();
  memory.clear();
  const S = await import(`../../src/store.js?confirm=${instances}`);
  await S.init(load);
  assert.equal(S.state.error, '');
  S.closeAllDialogs();
  S.state.planUndo = null;
  return S;
};
/** Store avec une semaine déjà générée (première génération directe, donc sans boîte). */
const withPlan = async () => {
  const S = await boot();
  assert.equal(S.requestGenerate(), 'done');
  assert.ok(S.state.plan);
  return S;
};
const snapshot = (S) => JSON.stringify(S.state.plan);
const names = (S) => S.state.ui.dialogs.map((d) => d.name);

test('aucun planning : « Générer » et « Semaine type » s\'exécutent tout de suite, sans boîte', async () => {
  for (const [request, expected] of [['requestGenerate', 'done'], ['requestReset', 'done']]) {
    const S = await boot();
    assert.equal(S.state.plan, null);
    assert.equal(S[request](), expected);
    assert.ok(S.state.plan, `${request} génère la semaine`);
    assert.deepEqual(names(S), []);
    assert.equal(S.state.planUndo, null, 'la première génération n\'a rien à annuler');
  }
});

test('aucun planning : la régénération d\'un jour ne fait rien et n\'ouvre aucune boîte', async () => {
  const S = await boot();
  assert.notEqual(S.requestRegenerateDay(2), 'asked');
  assert.equal(S.state.plan, null);
  assert.deepEqual(names(S), []);
});

test('planning existant : chaque demande ouvre la boîte confirmPlan avec son action, et le planning reste intact', async () => {
  const S = await withPlan();
  const before = snapshot(S);
  const cases = [[() => S.requestGenerate(), { action: 'generate', index: undefined }], [() => S.requestReset(), { action: 'reset', index: undefined }], [() => S.requestRegenerateDay(3), { action: 'day', index: 3 }]];
  for (const [ask, props] of cases) {
    assert.equal(ask(), 'asked');
    assert.deepEqual(names(S), ['confirmPlan']);
    assert.deepEqual(S.state.ui.dialogs[0].props, props);
    assert.equal(snapshot(S), before, 'rien n\'est écrasé tant que rien n\'est confirmé');
    assert.equal(S.state.planUndo, null);
    S.closeAllDialogs();
  }
});

test('double clic : une seule boîte dans la pile, même pour une autre action', async () => {
  const S = await withPlan();
  assert.equal(S.requestGenerate(), 'asked');
  assert.equal(S.requestGenerate(), 'asked');
  assert.equal(S.requestReset(), 'asked');
  assert.equal(S.requestRegenerateDay(1), 'asked');
  assert.deepEqual(names(S), ['confirmPlan']);
  assert.equal(S.state.ui.dialogs[0].props.action, 'generate', 'la première demande reste affichée');
});

test('fermer la boîte (Échap, clic hors de la boîte, « Garder ») ne touche pas au planning ; une nouvelle demande rouvre la boîte', async () => {
  const S = await withPlan();
  const before = snapshot(S);
  S.requestGenerate();
  S.closeDialog(S.state.ui.dialogs[0].id);
  assert.deepEqual(names(S), []);
  assert.equal(snapshot(S), before);
  assert.equal(S.state.planUndo, null);
  assert.equal(S.requestReset(), 'asked');
  assert.deepEqual(names(S), ['confirmPlan']);
});

test('confirmer « generate » et « reset » : planning remplacé, planUndo renseigné, « Annuler » le rétablit, toast du texte exact', async () => {
  for (const action of ['generate', 'reset']) {
    const S = await withPlan();
    const before = snapshot(S);
    assert.equal(S.confirmPlanAction(action), true);
    assert.notEqual(snapshot(S), before, 'nouvelle semaine');
    assert.ok(S.state.planUndo, 'une version à rétablir');
    assert.equal(S.state.ui.toast, 'Semaine remplacée. « Annuler » rétablit la version précédente.');
    assert.equal(S.undoPlan(), true);
    assert.equal(snapshot(S), before, '« Annuler » rétablit la version précédente');
  }
});

test('confirmer « day » : seul ce jour change, toast avec le libellé du jour, « Annuler » rétablit', async () => {
  const S = await withPlan();
  const before = JSON.parse(snapshot(S));
  const label = before.days[2].label;
  assert.equal(S.confirmPlanAction('day', 2), true);
  const after = S.state.plan;
  assert.notDeepEqual(after.days[2], before.days[2]);
  for (const i of [0, 1, 3, 4, 5, 6]) assert.deepEqual(JSON.parse(JSON.stringify(after.days[i])), before.days[i], `le jour ${i} ne change pas`);
  assert.equal(S.state.ui.toast, `${label} régénéré. « Annuler » rétablit la version précédente.`);
  assert.ok(S.state.planUndo);
  S.undoPlan();
  assert.equal(snapshot(S), JSON.stringify(before));
});

test('le planning disparaît avant la confirmation : génération et semaine type s\'exécutent, la régénération d\'un jour prévient', async () => {
  for (const action of ['generate', 'reset']) {
    const S = await withPlan();
    S.state.plan = null; // la synchronisation a remplacé le planning par un état sans semaine
    assert.equal(S.confirmPlanAction(action), true);
    assert.ok(S.state.plan, `${action} s'exécute quand même`);
  }
  const S = await withPlan();
  S.state.plan = null;
  assert.equal(S.confirmPlanAction('day', 2), false);
  assert.equal(S.state.plan, null);
  assert.equal(S.state.ui.toast, 'Ce jour n\'existe plus.');
  const T = await withPlan();
  const before = snapshot(T);
  assert.equal(T.confirmPlanAction('day', 99), false, 'un jour hors de la semaine');
  assert.equal(T.state.ui.toast, 'Ce jour n\'existe plus.');
  assert.equal(snapshot(T), before);
  assert.equal(T.confirmPlanAction('autre'), false, 'une action inconnue ne fait rien');
  assert.equal(snapshot(T), before);
});

test('les autres modifications du planning n\'ouvrent aucune confirmation', async () => {
  const S = await withPlan();
  assert.equal(S.removePlanMeal(0, 0), true);
  assert.equal(S.restorePlanMeal(0, 0), true);
  assert.equal(S.setPlanAdjust(1.1), true);
  assert.equal(S.setPlanDayAdjust(1, 1.2), true);
  S.setPlanDayActive(2, 900);
  S.setPlanDayCheat(3, true);
  assert.deepEqual(names(S), []);
});

test('textes de la boîte repris tels quels : titre, corps, bouton sûr et bouton qui écrase de chaque action', () => {
  assert.deepEqual(confirmTexts('generate'), {
    title: 'Remplacer la semaine ?',
    body: 'La semaine actuelle sera remplacée par une nouvelle semaine tirée au sort. Ta liste de courses sera recalculée.',
    safe: 'Garder la semaine actuelle',
    danger: 'Remplacer la semaine',
  });
  assert.deepEqual(confirmTexts('reset'), {
    title: 'Revenir à la semaine type ?',
    body: 'La semaine actuelle sera remplacée par une nouvelle semaine tirée d\'après ta semaine type ; tous les ajustements repartent à ×1. Ta liste de courses sera recalculée.',
    safe: 'Garder la semaine actuelle',
    danger: 'Revenir à la semaine type',
  });
  assert.deepEqual(confirmTexts('day', 'Mercredi'), {
    title: 'Régénérer le mercredi ?',
    body: 'Les repas du mercredi seront tirés de nouveau ; les autres jours ne changent pas. Ta liste de courses sera recalculée.',
    safe: 'Garder ce jour',
    danger: 'Régénérer le mercredi',
  });
});

test('ligne d\'indication : historique de synchronisation si un dépôt est réglé, sinon « Annuler » seul', async () => {
  assert.equal(syncNote('proprietaire/depot'), 'L\'ancienne semaine reste dans l\'historique de synchronisation : ouvre « Historique » pour la retrouver.');
  assert.equal(syncNote(''), 'Sans synchronisation, seul « Annuler » peut la rétablir, et seulement jusqu\'au rechargement de la page.');
  const S = await boot();
  assert.equal(S.state.sync.repo, '', 'sans synchronisation réglée, le dépôt est vide');
});
