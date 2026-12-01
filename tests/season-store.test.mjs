// Mois de référence du Planificateur côté store : horloge par défaut, forçage par l'utilisateur, retour à l'horloge, persistance, note d'écart.
// Le store est importé avec un stockage factice (le vrai navigateur n'existe pas ici) ; chaque « rechargement » est une nouvelle instance du module.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const load = async (file) => JSON.parse(await readFile(join(DATA, file), 'utf8')); // chemin relatif à data/, comme fetchJson du store

const memory = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => (memory.has(k) ? memory.get(k) : null), setItem: (k, v) => { memory.set(k, String(v)); }, removeItem: (k) => { memory.delete(k); } },
});
const { nextTick } = await import('../src/vue.js');
const KEY = 'nutricible:v1:month';
let instances = 0;
/** Une page « rechargée » : nouvelle instance du store, initialisée depuis le stockage. */
const boot = async () => {
  instances += 1;
  const S = await import(`../src/store.js?page=${instances}`);
  await S.init(load);
  assert.equal(S.state.error, '');
  return S;
};
const realMonth = () => new Date().getMonth() + 1;

test('sans forçage, le mois est celui de l\'horloge ; refreshClockMonth le relit', async () => {
  const S = await boot();
  assert.equal(S.state.ui.month, null);
  S.refreshClockMonth(new Date(2026, 7, 3));
  assert.equal(S.clockMonth.value, 8);
  assert.equal(S.monthSelected.value, 8);
  assert.equal(S.plannerCtx.value.month, 8, 'le contexte du Planificateur reçoit le mois effectif');
  S.refreshClockMonth(new Date(2026, 11, 31));
  assert.equal(S.monthSelected.value, 12);
});

test('forcer un mois puis le supprimer : setMonth(7) donne 7, setMonth(null) rend la main à l\'horloge ; une valeur invalide supprime le forçage', async () => {
  const S = await boot();
  S.refreshClockMonth(new Date(2026, 7, 3));
  S.setMonth(7);
  assert.equal(S.state.ui.month, 7);
  assert.equal(S.monthSelected.value, 7);
  assert.equal(S.plannerCtx.value.month, 7);
  S.refreshClockMonth(new Date(2026, 8, 1));
  assert.equal(S.monthSelected.value, 7, 'le forçage l\'emporte sur l\'horloge');
  S.setMonth(null);
  assert.equal(S.state.ui.month, null);
  assert.equal(S.monthSelected.value, 9, 'retour à l\'horloge');
  S.setMonth(3);
  for (const bad of [13, 0, 2.5, '5', undefined, NaN]) {
    S.setMonth(3);
    S.setMonth(bad);
    assert.equal(S.state.ui.month, null, String(bad));
    assert.equal(S.monthSelected.value, 9);
  }
});

test('persistance : le forçage est enregistré sous nutricible:v1:month, le retour à l\'horloge aussi, et les deux survivent à un rechargement', async () => {
  const S = await boot();
  S.setMonth(7);
  await nextTick();
  assert.equal(memory.get(KEY), '7');
  const reloaded = await boot();
  assert.equal(reloaded.state.ui.month, 7);
  assert.equal(reloaded.monthSelected.value, 7);
  reloaded.setMonth(null); // « Automatique »
  await nextTick();
  assert.equal(memory.get(KEY), 'null');
  const again = await boot();
  assert.equal(again.state.ui.month, null, 'le retour à l\'horloge persiste après un rechargement');
  again.refreshClockMonth(new Date(2026, 4, 10));
  assert.equal(again.monthSelected.value, 5);
  // Une valeur enregistrée invalide (fichier édité à la main) est ignorée.
  for (const raw of ['13', '"juillet"', '2.5', '[]', '{']) {
    memory.set(KEY, raw);
    assert.equal((await boot()).state.ui.month, null, raw);
  }
});

test('generatePlan : le mois du planning est le mois forcé, sinon celui de l\'horloge relu à la génération', async () => {
  const S = await boot();
  S.setMonth(7);
  S.refreshClockMonth(new Date(2026, 0, 15));
  assert.equal(S.generatePlan(), true);
  assert.equal(S.state.plan.month, 7, 'mois forcé');
  S.setMonth(null);
  const stale = (realMonth() % 12) + 1; // un mois qui n'est pas le mois réel : la page est « restée ouverte »
  S.refreshClockMonth(new Date(2026, stale - 1, 15));
  assert.equal(S.monthSelected.value, stale);
  const before = realMonth();
  S.generatePlan();
  const after = realMonth(); // tolère un changement de mois pendant l'appel
  assert.ok([before, after].includes(S.state.plan.month), `plan.month ${S.state.plan.month} ≠ mois réel`);
  assert.ok([before, after].includes(S.monthSelected.value), 'generatePlan relit l\'horloge avant de construire le contexte');
});

test('changer le mois, le forçage ou l\'horloge ne modifie jamais le planning établi', async () => {
  const S = await boot();
  S.setMonth(7);
  S.generatePlan();
  const snapshot = JSON.stringify(S.state.plan);
  S.setMonth(1);
  S.refreshClockMonth(new Date(2026, 1, 1));
  S.setMonth(null);
  assert.equal(JSON.stringify(S.state.plan), snapshot);
  const view = JSON.stringify(S.planView.value);
  S.setMonth(12);
  assert.equal(JSON.stringify(S.planView.value), view, 'la lecture du planning suit plan.month, pas le sélecteur');
  assert.equal(S.planView.value.month, 7);
  // Régénérer un jour garde le mois de la semaine, même si le sélecteur est ailleurs.
  S.regeneratePlanDay(2);
  assert.equal(S.state.plan.month, 7);
});

test('planMonthNote : vide sans planning ou au même mois ; sinon explique l\'écart (planning sans mois, ou préparé pour un autre mois)', async () => {
  const S = await boot();
  S.state.plan = null;
  S.setMonth(8);
  assert.equal(S.planMonthNote.value, '', 'aucun planning');
  const plan = (month) => ({ v: 2, seed: 1, month, adjust: 1, days: [{ label: 'Lundi', active: 0, cheat: false, seed: 1, adjust: 1, meals: [], removed: [] }] });
  S.state.plan = plan(8);
  assert.equal(S.planMonthNote.value, '', 'même mois');
  S.state.plan = plan(7);
  assert.equal(S.planMonthNote.value, 'Cette semaine a été préparée pour juillet. Génère-la à nouveau pour août.');
  S.state.plan = plan(null);
  assert.equal(S.planMonthNote.value, 'Cette semaine a été préparée sans tenir compte de la saison. Génère-la à nouveau pour appliquer août.');
  // La note suit aussi l'horloge : sans forçage, une semaine de juillet signale l'écart dès que l'horloge passe à août.
  S.state.plan = plan(7);
  S.setMonth(null);
  S.refreshClockMonth(new Date(2026, 6, 20));
  assert.equal(S.planMonthNote.value, '');
  S.refreshClockMonth(new Date(2026, 7, 1));
  assert.equal(S.planMonthNote.value, 'Cette semaine a été préparée pour juillet. Génère-la à nouveau pour août.');
});
