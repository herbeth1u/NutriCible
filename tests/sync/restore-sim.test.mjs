// tests/sync/restore-sim.test.mjs — la restauration d'une version converge sur trois appareils aux horloges décalées de +2 jours, −2 jours et 0 : un seul commit de plus, aucune révision refusée.
// Un appareil est l'application (le store, qui restaure) ; les deux autres sont des moteurs complets sur le même fournisseur en mémoire, qui garde chaque version. Temps simulé, aucun réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { memory, boot, mealDef, setConn, setup } from './store-harness.mjs';
import { nextTick } from '../../src/vue.js';
import { FICTIVE } from '../helpers.mjs';
import { createDevice, DATA_FORMAT } from './engine-helpers.mjs';
import { ops } from './store-history-helpers.mjs';
import { parse } from '../../src/sync/file.js';
import { fingerprint } from '../../src/sync/records.js';
import { sanitizeUser } from '../../src/store/format/sanitize.js';
import { plain } from '../../src/store/state.js';

globalThis.fetch = async () => { throw new Error('aucune requête réseau attendue dans ce test'); };
const DAY = 86_400_000;
const SKEWS = { '+2 jours': 2 * DAY, '−2 jours': -2 * DAY, 0: 0 };
const remoteMeal = (id, name) => ({ id, name, category: 'Déjeuner', tags: [], time: 5, notes: '', prep: '', variant: '', items: [['aliment-recueil-01', 50]], internal: [] });

/** Les trois appareils : l'application (`S`, décalage `skew`) et deux moteurs (`B`, `C`) aux deux autres décalages. */
async function world(skew) {
  memory.clear();
  const S = await boot();
  S.state.planUndo = null;
  setConn();
  const env = setup();
  const { timers, provider } = env;
  env.deps.now = () => timers.now() + skew; // l'horloge murale de l'application est décalée, pas le temps simulé
  const others = Object.values(SKEWS).filter((ms) => ms !== skew);
  const device = (offsetMs, deviceId) => createDevice({ user: sanitizeUser({}), inner: provider, timers, offsetMs, deviceId });
  const [B, C] = [device(others[0], 'bbbbbbbb'), device(others[1], 'cccccccc')];
  S.startSync(env.deps);
  B.engine.start();
  C.engine.start();
  /** Fait avancer le temps simulé jusqu'à la fin d'une promesse (un cycle attend ses créneaux de requêtes). */
  const pump = async (promise) => {
    let done = false;
    promise.then(() => { done = true; }, () => { done = true; });
    for (let i = 0; i < 400 && !done; i += 1) await timers.advance(500);
    assert.ok(done, 'le cycle se termine');
  };
  /** Trois tours d'échanges : chaque appareil lit, fusionne et envoie. */
  const sweep = async () => { for (let round = 0; round < 3; round += 1) { await pump(S.syncNow()); await pump(B.engine.syncNow()); await pump(C.engine.syncNow()); } };
  const remote = () => parse(provider.remote().text, { dataFormat: DATA_FORMAT }).records;
  const states = () => [plain(S.state.plan), B.port.snapshot().plan, C.port.snapshot().plan];
  const mealNames = () => [S.state.user.meals, B.port.snapshot().meals, C.port.snapshot().meals].map((meals) => meals.map((m) => m.name).sort());
  const change = async (fn) => { fn(); await nextTick(); };
  await pump(S.syncNow());
  await sweep();
  return { S, B, C, env, provider, timers, pump, sweep, remote, states, mealNames, change, latest: async () => (await S.loadHistory({ page: 1 })).entries[0].id };
}
/** `n` appels de plus à `push` du fournisseur et `v` versions de plus, depuis le point de départ `from` (aucune révision refusée : une tentative par version). */
const since = (w) => { const [pushes, versions] = [ops(w.provider, 'push'), w.provider.versions.length]; return () => ({ pushes: ops(w.provider, 'push') - pushes, versions: w.provider.versions.length - versions }); };
const planOf = (w) => fingerprint(w.remote().plan.v);
const allPlans = (w) => w.states().map(fingerprint);

for (const skew of Object.keys(SKEWS)) {
  const ms = SKEWS[skew];
  const label = `l'application a l'horloge à ${skew}`;

  test(`H1 : restaurer le planning d'une ancienne version : un commit de plus, aucune révision refusée, trois appareils identiques (${label})`, async () => {
    const w = await world(ms);
    await w.change(() => { w.S.saveProfile({ ...FICTIVE }); assert.equal(w.S.generatePlan(), true); });
    await w.sweep();
    const v1 = await w.latest();
    const first = planOf(w);
    await w.change(() => assert.equal(w.S.generatePlan(), true));
    await w.sweep();
    assert.notEqual(planOf(w), first);
    assert.deepEqual([...new Set(allPlans(w))], [planOf(w)], 'les trois appareils ont la nouvelle semaine');
    const delta = since(w);
    assert.deepEqual(await w.S.restoreVersion(v1, ['plan']), { ok: true, restored: ['plan'], changed: 1 });
    await w.pump(w.S.syncNow());
    await w.sweep();
    assert.deepEqual(delta(), { pushes: 1, versions: 1 }, 'une seule écriture, jamais refusée pour révision périmée');
    assert.equal(planOf(w), first);
    assert.deepEqual([...new Set(allPlans(w))], [first], 'convergence : les trois appareils ont la semaine restaurée');
    for (const d of [w.B, w.C]) assert.equal(d.engine.getStatus().status, 'idle');
    w.S.stopSync();
  });

  test(`H2 : restaurer le planning ne perd pas un repas créé depuis (${label})`, async () => {
    const w = await world(ms);
    await w.change(() => { w.S.saveProfile({ ...FICTIVE }); assert.equal(w.S.generatePlan(), true); });
    await w.sweep();
    const v1 = await w.latest();
    const first = planOf(w);
    w.B.port.edit((u) => u.meals.push(remoteMeal('repas-de-b', 'Repas créé sur B')));
    w.B.engine.notifyChange();
    await w.sweep();
    await w.change(() => assert.equal(w.S.generatePlan(), true));
    await w.sweep();
    assert.deepEqual(await w.S.restoreVersion(v1, ['plan']), { ok: true, restored: ['plan'], changed: 1 });
    await w.sweep();
    assert.equal(planOf(w), first);
    assert.deepEqual(w.mealNames(), [['Repas créé sur B'], ['Repas créé sur B'], ['Repas créé sur B']], 'le repas est conservé sur les trois appareils');
    w.S.stopSync();
  });

  test(`H3 : restauration et régénération simultanées sur la même clé : le plus récent gagne, convergence, aucun conflit (${label})`, async () => {
    const w = await world(ms);
    await w.change(() => { w.S.saveProfile({ ...FICTIVE }); assert.equal(w.S.generatePlan(), true); });
    await w.sweep();
    const v1 = await w.latest();
    const first = planOf(w);
    await w.change(() => assert.equal(w.S.generatePlan(), true));
    await w.sweep();
    // B est hors ligne : il régénère le planning de son côté pendant que l'application restaure l'ancien.
    w.B.net.offline = true;
    w.B.port.edit((u) => { u.plan = { ...u.plan, seed: u.plan.seed + 1, adjust: 1.1 }; });
    w.B.engine.notifyChange();
    await w.timers.advance(3000);
    const tB = w.B.port.saved().meta.plan.t;
    const regenerated = fingerprint(w.B.port.snapshot().plan);
    assert.deepEqual(await w.S.restoreVersion(v1, ['plan']), { ok: true, restored: ['plan'], changed: 1 });
    await w.pump(w.S.syncNow());
    const tS = JSON.parse(memory.get('nutricible:v1:sync')).meta.plan.t;
    assert.notEqual(tS, tB);
    w.B.net.offline = false;
    const delta = since(w);
    await w.sweep();
    const winner = tS > tB ? first : regenerated;
    assert.equal(w.remote().plan.t, tS > tB ? tS : tB, 'le plus récent gagne');
    assert.equal(planOf(w), winner);
    assert.deepEqual([...new Set(allPlans(w))], [winner], 'convergence');
    assert.ok(delta().pushes <= 1 && delta().versions === delta().pushes, 'au plus un envoi de plus, aucun refusé');
    for (const d of [w.B, w.C]) assert.equal(d.engine.getStatus().status, 'idle');
    assert.equal(w.S.state.sync.status, 'idle');
    w.S.stopSync();
  });

  test(`H4 : un repas supprimé depuis ressuscite sur les trois appareils (${label})`, async () => {
    const w = await world(ms);
    await w.change(() => w.S.saveMeal(mealDef(w.S, 'Repas à retrouver')));
    await w.sweep();
    const v1 = await w.latest();
    const id = w.S.state.user.meals[0].id;
    w.B.port.edit((u) => { u.meals = u.meals.filter((m) => m.id !== id); });
    w.B.engine.notifyChange();
    await w.sweep();
    assert.deepEqual(w.mealNames(), [[], [], []], 'supprimé partout');
    const delta = since(w);
    assert.deepEqual(await w.S.restoreVersion(v1, ['meals']), { ok: true, restored: ['meals'], changed: 1 });
    await w.sweep();
    assert.deepEqual(w.mealNames(), [['Repas à retrouver'], ['Repas à retrouver'], ['Repas à retrouver']]);
    assert.deepEqual(delta(), { pushes: 1, versions: 1 });
    w.S.stopSync();
  });
}
