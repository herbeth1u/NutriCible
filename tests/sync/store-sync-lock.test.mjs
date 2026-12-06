// tests/sync/store-sync-lock.test.mjs — verrou d'onglet (cas limite 36) et notification des modifications remplacées (§ 7.4) de l'intégration au store.
// Les Web Locks sont simulés (`createFakeLocks`) ; une autre page est jouée par un verrou pris à la main et par des écritures dans le stockage factice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { memory, KEY, boot, mealDef, setConn, setup, stored } from './store-harness.mjs';
import { nextTick } from '../../src/vue.js';
import { DATA_FORMAT, remoteText } from './engine-helpers.mjs';
import { parse } from '../../src/sync/file.js';
import { live, t } from './helpers.mjs';

/** Web Locks minimal : `request(nom, [options], callback)` avec `ifAvailable` et `signal`, un seul détenteur à la fois, file d'attente dans l'ordre. */
function createFakeLocks() {
  let held = false;
  const queue = [];
  const run = ({ cb, resolve, reject }) => {
    held = true;
    Promise.resolve().then(() => cb({ name: 'nutricible-sync' })).then(resolve, reject).finally(() => { held = false; const next = queue.shift(); if (next) run(next); });
  };
  return {
    held: () => held,
    waiting: () => queue.length,
    request(name, a, b) {
      const [opts, cb] = typeof a === 'function' ? [{}, a] : [a, b];
      return new Promise((resolve, reject) => {
        const entry = { cb, resolve, reject };
        if (!held) return run(entry);
        if (opts.ifAvailable) return Promise.resolve().then(() => cb(null)).then(resolve, reject);
        queue.push(entry);
        opts.signal?.addEventListener('abort', () => { const i = queue.indexOf(entry); if (i >= 0) { queue.splice(i, 1); reject(new DOMException('annulé', 'AbortError')); } });
      });
    },
  };
}

/** Un autre onglet qui détient le verrou : rend la fonction qui le relâche. */
async function otherTab(locks) {
  let release;
  const taken = new Promise((resolve) => { locks.request('nutricible-sync', () => { resolve(); return new Promise((r) => { release = r; }); }); });
  await taken;
  return () => release();
}

test('verrou libre : l\'onglet synchronise, garde le verrou, le rend à stopSync', async () => {
  memory.clear();
  const S = await boot();
  setConn();
  const locks = createFakeLocks();
  const { provider, deps, settle } = setup({ locks });
  S.startSync(deps);
  await settle();
  assert.equal(S.state.sync.otherTab, false);
  assert.equal(locks.held(), true);
  assert.ok(provider.calls.length > 0);
  S.stopSync();
  await settle();
  assert.equal(locks.held(), false);
});

test('verrou pris par un autre onglet : otherTab, aucune requête ; à l\'acquisition, l\'état est relu du stockage avant le premier cycle', async () => {
  memory.clear();
  const S = await boot();
  setConn();
  const locks = createFakeLocks();
  const release = await otherTab(locks);
  const { provider, deps, settle } = setup({ locks });
  S.startSync(deps);
  await settle();
  assert.equal(S.state.sync.otherTab, true);
  assert.equal(S.state.sync.status, 'off');
  assert.equal(provider.calls.length, 0, 'l\'onglet en attente n\'émet aucune requête');
  // L'autre onglet a modifié les données, puis se ferme.
  memory.set(KEY('meals'), JSON.stringify([{ id: 'repas-autre-onglet', name: 'Écrit par l\'autre onglet', category: 'Dîner', tags: [], time: 5, notes: '', prep: '', variant: '', items: [['aliment-recueil-01', 50]], internal: [] }]));
  assert.equal(S.state.user.meals.length, 0, 'pas encore relu');
  release();
  await settle();
  assert.equal(S.state.sync.otherTab, false);
  assert.deepEqual(S.state.user.meals.map((m) => m.id), ['repas-autre-onglet'], 'état relu du stockage');
  assert.ok(provider.calls.length > 0, 'le moteur a démarré');
  const file = provider.remote().text;
  assert.ok(file.includes('meal/repas-autre-onglet'), 'le premier cycle envoie ce qui a été relu');
  S.stopSync();
});

test('stopSync pendant l\'attente : le verrou n\'est jamais pris, rien ne démarre', async () => {
  memory.clear();
  const S = await boot();
  setConn();
  const locks = createFakeLocks();
  const release = await otherTab(locks);
  const { provider, deps, settle } = setup({ locks });
  S.startSync(deps);
  await settle();
  assert.equal(locks.waiting(), 1);
  S.stopSync();
  await settle();
  assert.equal(locks.waiting(), 0);
  assert.equal(S.state.sync.otherTab, false);
  release();
  await settle();
  assert.equal(provider.calls.length, 0);
  assert.equal(S.state.sync.status, 'off');
});

test('sans navigator.locks : le moteur démarre sans verrou', async () => {
  memory.clear();
  const S = await boot();
  setConn();
  const { provider, deps, settle } = setup({ locks: undefined });
  Object.assign(deps, { locks: null });
  S.startSync(deps);
  await settle();
  assert.equal(S.state.sync.otherTab, false);
  assert.ok(provider.calls.length > 0);
  S.stopSync();
});

// ------------------------------------------------------------------ modifications remplacées
const FAR = 4_000_000_000_000;

test('modifications locales non envoyées remplacées par un autre appareil : un seul toast, avec le bon nombre, une fois par cycle', async () => {
  memory.clear();
  const S = await boot();
  setConn();
  const { provider, deps, settle } = setup();
  S.saveMeal({ ...mealDef(S, 'Repas A'), id: 'repas-a' });
  S.saveMeal({ ...mealDef(S, 'Repas B'), id: 'repas-b' });
  S.startSync(deps);
  await settle();
  assert.equal(S.state.ui.toast, '', 'aucune perte : aucun toast');
  // Hors envoi (le minuteur d'envoi attend 1,5 s), l'utilisateur modifie les deux repas ; un autre appareil a écrit les mêmes repas, plus récents.
  S.saveMeal({ ...S.state.user.meals[0], name: 'Repas A local' });
  S.saveMeal({ ...S.state.user.meals[1], name: 'Repas B local' });
  await nextTick();
  const other = { ...mealDef(S, 'x'), items: [['aliment-recueil-01', 50]] };
  const text = remoteText({
    ...parse(provider.remote().text, { dataFormat: DATA_FORMAT }).records,
    'meal/repas-a': live(t(FAR, 0, 'bbbbbbbb'), { ...other, id: 'repas-a', name: 'Repas A distant' }),
    'meal/repas-b': live(t(FAR, 1, 'bbbbbbbb'), { ...other, id: 'repas-b', name: 'Repas B distant' }),
  });
  provider.writeRemote(text);
  await settle();
  assert.equal(S.state.ui.toast, '2 modification(s) remplacée(s) par celle(s) d\'un autre appareil.');
  assert.deepEqual(S.state.user.meals.map((m) => m.name), ['Repas A distant', 'Repas B distant']);
  S.state.ui.toast = '';
  S.saveMeal(mealDef(S, 'Repas C')); // nouvelle émission d'état dans le même cycle (replaced reste affiché) : pas de second toast
  await nextTick();
  assert.equal(S.state.ui.toast, '');
  await settle();
  await S.syncNow();
  await S.syncNow();
  assert.equal(S.state.ui.toast, '', 'cycles suivants sans nouvelle perte : aucun toast');
  S.stopSync();
  assert.ok(stored('meals').length === 3);
});
