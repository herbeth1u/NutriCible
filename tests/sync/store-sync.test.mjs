// tests/sync/store-sync.test.mjs — intégration de la synchronisation au store (lot 4) : démarrage, détection des modifications, application des données distantes, jeton.
// Le store est importé avec un stockage factice et un fournisseur en mémoire ; aucun réseau, aucune attente réelle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { memory, KEY, CONN, boot, mealDef, setConn, setup, stored } from './store-harness.mjs';
import { nextTick } from '../../src/vue.js';
import { FICTIVE } from '../helpers.mjs';
import { remoteText } from './engine-helpers.mjs';
import { createFakeGithub } from './fake-github.mjs';
import { live, t } from './helpers.mjs';

const FAR = 4_000_000_000_000; // un autre appareil « du futur » : ses enregistrements l'emportent sur tout ce qui est local
const remoteMeal = (id, name) => ({ id, name, category: 'Dîner', tags: [], time: 5, notes: '', prep: '', variant: '', items: [['aliment-recueil-01', 50]], internal: [] });
let fetchCalls = 0;
globalThis.fetch = async () => { fetchCalls += 1; throw new Error('aucune requête réseau attendue dans ce test'); };

test('sans sync-conn : aucune requête (fetch, fournisseur), état off, rien ne démarre', async () => {
  memory.clear();
  const S = await boot();
  const { provider, timers, deps, settle } = setup();
  S.startSync(deps);
  S.saveMeal(mealDef(S, 'Repas sans synchro'));
  await nextTick();
  await settle(120_000);
  assert.equal(S.state.sync.status, 'off');
  assert.equal(S.state.sync.otherTab, false);
  assert.equal(provider.calls.length, 0);
  assert.equal(fetchCalls, 0);
  assert.equal(timers.pending(), 0, 'aucun minuteur armé');
  assert.equal(await S.syncNow(), null);
  assert.equal(memory.has(KEY('sync')), false, 'aucune clé sync créée sans paramètre');
  S.stopSync();
});

test('avec sync-conn : le moteur démarre, une clé sync (deviceId stable) est écrite, le jeton n\'est publié nulle part', async () => {
  memory.clear();
  const S = await boot(); // sans paramètres : init ne démarre rien
  setConn();
  const { provider, deps, settle } = setup();
  S.startSync(deps);
  await settle();
  assert.deepEqual(provider.calls.map((c) => c.op).slice(0, 3), ['check', 'pull', 'push']);
  assert.equal(S.state.sync.status, 'idle');
  assert.equal(S.state.sync.repo, CONN.repo);
  assert.match(S.state.sync.deviceId, /^[0-9a-z]{8}$/);
  assert.ok(S.state.sync.lastSyncAt > 0);
  const sync = stored('sync');
  assert.equal(sync.deviceId, S.state.sync.deviceId);
  assert.equal(sync.dirty, false);
  S.stopSync();
  assert.equal(S.state.sync.status, 'off');
  const again = setup();
  S.startSync(again.deps);
  assert.equal(stored('sync').deviceId, sync.deviceId, 'le deviceId survit à un redémarrage');
  S.stopSync();
});

test('init démarre la synchronisation quand des paramètres existent ; invariant 8 : le jeton n\'apparaît que sous sync-conn', async () => {
  memory.clear();
  const gh = createFakeGithub();
  setConn({ provider: 'github', ...gh.conn });
  globalThis.fetch = gh.fetch;
  const S = await boot(); // init → startSync() sans dépendances : fournisseur GitHub, `fetch` simulé
  for (let i = 0; i < 100 && !gh.state.file; i += 1) await new Promise((resolve) => { setTimeout(resolve, 5); });
  assert.ok(gh.state.file, 'le dépôt simulé a reçu le fichier de synchronisation');
  assert.match(gh.state.file.message, /^sync [0-9a-z]{8}$/);
  S.saveMeal(mealDef(S, 'Repas du balayage'));
  await nextTick();
  const where = [...memory].filter(([, v]) => v.includes(gh.conn.token)).map(([k]) => k);
  assert.deepEqual(where, [KEY('sync-conn')]);
  assert.ok(!gh.state.file.text.includes(gh.conn.token), 'le jeton n\'est pas dans le fichier distant');
  assert.ok(!JSON.stringify(S.state).includes(gh.conn.token), 'ni dans l\'état publié');
  S.stopSync();
  globalThis.fetch = async () => { fetchCalls += 1; throw new Error('aucune requête réseau attendue dans ce test'); };
});

// ------------------------------------------------------------------ modifications locales
const FOOD = { name: 'Aliment test', type: 'Légumes', state: 'tel quel', unit: 'g', per100: { kcal: 30, protein: 1, carbs: 5, fat: 0.2, fiber: 2 } };
const ownMeal = (S) => S.state.user.meals[0].id;
const addMeal = (S) => S.saveMeal(mealDef(S, 'Repas de départ'));
const hide = (S) => S.deleteFood(S.foods.value.find((f) => f.origin !== 'perso').id);
// [nom, préparation (non comptée), action]
const ACTIONS = [
  ['ajouter un repas', () => {}, (S) => S.saveMeal(mealDef(S, 'Nouveau repas'))],
  ['modifier un repas', addMeal, (S) => S.saveMeal({ ...S.state.user.meals[0], name: 'Repas renommé' })],
  ['supprimer un repas', addMeal, (S) => { S.addToDay(ownMeal(S)); S.deleteMeal(ownMeal(S)); }],
  ['ajouter un aliment', () => {}, (S) => S.addFood(FOOD)],
  ['modifier un aliment perso', (S) => S.addFood(FOOD), (S) => S.updateFood(S.state.user.foods[0].id, { name: 'Aliment renommé' })],
  ['modifier un aliment du recueil', () => {}, (S) => S.updateFood(S.foods.value.find((f) => f.origin !== 'perso').id, { name: 'Nom modifié' })],
  ['masquer un aliment du recueil', () => {}, hide],
  ['restaurer un aliment', hide, (S) => S.restoreFood(S.state.user.deletedFoods[0])],
  ['supprimer un aliment perso', (S) => S.addFood(FOOD), (S) => S.deleteFood(S.state.user.foods[0].id)],
  ['remplacer un repas dans Ma journée', (S) => { addMeal(S); S.addToDay(S.meals.value.find((m) => m.origin !== 'perso').id); }, (S) => S.replaceInDay(0, S.state.day.items[0].meal, ownMeal(S))],
  ['semaine type', () => {}, (S) => S.setWeekDay(2, { active: 900 })],
  ['Ma journée', () => {}, (S) => S.addToDay(S.meals.value[0].id)],
  ['profil', () => {}, (S) => S.saveProfile({ ...FICTIVE })],
  ['planificateur', (S) => S.saveProfile({ ...FICTIVE }), (S) => assert.equal(S.generatePlan(), true)],
];

test('chaque action du store qui change une donnée synchronisée déclenche exactement un notifyChange', async () => {
  memory.clear();
  const S = await boot();
  setConn();
  const { box, deps, settle } = setup();
  S.startSync(deps);
  await settle();
  for (const [name, prep, act] of ACTIONS) {
    prep(S);
    await nextTick();
    await settle(); // préparation envoyée, cycle terminé
    box.notify = 0;
    act(S);
    await nextTick();
    assert.equal(box.notify, 1, name);
    await settle();
  }
  S.stopSync();
});

test('plusieurs modifications dans le même tour sont regroupées en un seul notifyChange', async () => {
  memory.clear();
  const S = await boot(); // sans paramètres : init ne démarre rien
  setConn();
  const { box, deps, settle } = setup();
  S.startSync(deps);
  await settle();
  box.notify = 0;
  S.saveMeal(mealDef(S, 'Repas A'));
  S.saveMeal(mealDef(S, 'Repas B'));
  S.setWeekDay(1, { active: 700 });
  await nextTick();
  assert.equal(box.notify, 1);
  S.stopSync();
});

test('les préférences d\'interface ne déclenchent rien', async () => {
  memory.clear();
  const S = await boot(); // sans paramètres : init ne démarre rien
  setConn();
  const { box, deps, settle } = setup();
  S.startSync(deps);
  await settle();
  box.notify = 0;
  S.setTab('foods');
  S.state.ui.filters.q = 'poulet';
  S.state.ui.foodFilters.q = 'riz';
  S.setMonth(5);
  S.cycleTheme();
  await nextTick();
  assert.equal(box.notify, 0);
  assert.equal(S.state.sync.status, 'idle');
  S.stopSync();
});

// ------------------------------------------------------------------ données distantes
test('données distantes : revalidées, écrites dans state, persistées par les observateurs existants, sans écho (invariant 6)', async () => {
  memory.clear();
  const S = await boot(); // sans paramètres : init ne démarre rien
  setConn();
  const { provider, box, deps, settle } = setup();
  const remote = {
    'meal/repas-distant': live(t(FAR, 0, 'bbbbbbbb'), remoteMeal('repas-distant', 'Repas distant')),
    'meal/sans-nom': live(t(FAR, 1, 'bbbbbbbb'), { id: 'sans-nom' }),
    week: live(t(FAR, 2, 'bbbbbbbb'), Array.from({ length: 7 }, () => ({ active: 99_999, cheat: false }))),
    day: live(t(FAR, 3, 'bbbbbbbb'), { active: 99_999, cheat: false, global: 1, items: [] }),
    'del/aliment-recueil-02': live(t(FAR, 4, 'bbbbbbbb'), true),
  };
  provider.writeRemote(remoteText(remote));
  S.startSync(deps);
  await settle();
  await nextTick();
  assert.deepEqual(S.state.user.meals.map((m) => m.id), ['repas-distant']);
  assert.deepEqual(S.state.user.deletedFoods, ['aliment-recueil-02']);
  assert.equal(S.state.user.week[0].active, S.config.value.activity.max, 'la semaine distante est revalidée (plafond des calories actives)');
  assert.equal(S.state.day.active, S.config.value.activity.max, 'ma journée distante est revalidée');
  assert.equal(stored('meals')[0].id, 'repas-distant', 'persistée en local par les observateurs de init.js');
  assert.deepEqual(stored('deletedFoods'), ['aliment-recueil-02']);
  assert.equal(box.notify, 0, 'aucun écho : l\'application des données distantes ne notifie pas');
  const pushes = () => provider.calls.filter((c) => c.op === 'push').length;
  const before = pushes();
  await settle(120_000);
  assert.equal(pushes(), before, 'aucun envoi de plus : rien n\'a changé localement');
  assert.equal(box.notify, 0);
  assert.equal(S.state.sync.status, 'idle');
  S.stopSync();
});

test('un état de stockage plein sur la clé sync (cas 34) : le cycle continue en mémoire, state.sync.error le dit', async () => {
  memory.clear();
  const S = await boot(); // sans paramètres : init ne démarre rien
  setConn();
  const real = globalThis.localStorage.setItem;
  const { deps, settle } = setup();
  globalThis.localStorage.setItem = (k, v) => { if (k === KEY('sync')) throw new Error('QuotaExceededError'); real(k, v); };
  S.startSync(deps);
  await settle();
  assert.equal(S.state.sync.status, 'error');
  assert.match(S.state.sync.error, /stockage plein/);
  globalThis.localStorage.setItem = real;
  S.stopSync();
});

test('disconnectSync : supprime sync-conn (jeton compris), arrête le moteur, garde les données et la clé sync', async () => {
  memory.clear();
  const S = await boot(); // sans paramètres : init ne démarre rien
  setConn();
  const { provider, deps, settle } = setup();
  S.startSync(deps);
  await settle();
  S.saveMeal(mealDef(S, 'Repas conservé'));
  await nextTick();
  S.disconnectSync();
  assert.equal(memory.has(KEY('sync-conn')), false);
  assert.ok(memory.has(KEY('sync')));
  assert.equal(S.state.user.meals.length, 1);
  assert.equal(S.state.sync.status, 'off');
  assert.equal(S.state.sync.repo, '');
  assert.match(S.state.ui.toast, /Synchronisation désactivée/);
  const calls = provider.calls.length;
  await settle(120_000);
  assert.equal(provider.calls.length, calls, 'plus aucune requête après la déconnexion');
});
