// Store (lot 3) : semaine type { active, cheat }, « Ma journée », jours du planning (setWeekDay, setMyDayActive/Cheat, setPlanDayActive/Cheat, loadDay).
// Stockage factice : chaque « rechargement » est une nouvelle instance du module store.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FICTIVE } from './helpers.mjs';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const load = async (file) => JSON.parse(await readFile(join(DATA, file), 'utf8'));
const memory = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => (memory.has(k) ? memory.get(k) : null), setItem: (k, v) => { memory.set(k, String(v)); }, removeItem: (k) => { memory.delete(k); } },
});
const { nextTick } = await import('../src/vue.js');
let instances = 0;
const boot = async () => {
  instances += 1;
  const S = await import(`../src/store.js?day=${instances}`);
  await S.init(load);
  assert.equal(S.state.error, '');
  return S;
};
const origin = (S) => S.state.base.week.map(({ active, cheat }) => ({ active, cheat }));

test('setWeekDay : règle les calories actives et le cheat meal d\'un jour, borne les valeurs, ignore ce qui ne change rien', async () => {
  memory.clear();
  const S = await boot();
  assert.equal(S.weekCustom.value, false);
  assert.equal(S.setWeekDay(0, { active: 900 }), true);
  assert.equal(S.week.value[0].active, 900);
  assert.equal(S.weekCustom.value, true);
  assert.deepEqual(S.state.user.week.length, 7);
  assert.equal(S.setWeekDay(0, { active: 900 }), false, 'même valeur : rien ne change');
  assert.equal(S.setWeekDay(0, { active: '1250.6' }), true);
  assert.equal(S.week.value[0].active, 1251, 'texte numérique arrondi à l\'entier');
  S.setWeekDay(0, { active: -40 });
  assert.equal(S.week.value[0].active, 0, 'négatif ramené à 0');
  S.setWeekDay(0, { active: 10 ** 7 });
  assert.equal(S.week.value[0].active, S.config.value.activity.max, 'plafonné à activity.max');
  assert.equal(S.setWeekDay(1, { cheat: true }), true);
  assert.equal(S.week.value[1].cheat, true);
  assert.equal(S.setWeekDay(1, { cheat: 'oui' }), true, 'seul true coche la case');
  assert.equal(S.week.value[1].cheat, false);
  for (const bad of [[-1, {}], [7, {}], [1.5, {}], ['0', {}], [0, null], [0, 5]]) assert.equal(S.setWeekDay(...bad), false, JSON.stringify(bad));
});

test('setWeekDay : revenir à la semaine d\'origine remet state.user.week à null ; resetWeek rétablit l\'origine', async () => {
  memory.clear();
  const S = await boot();
  const [first] = origin(S);
  S.setWeekDay(0, { active: first.active + 100 });
  assert.notEqual(S.state.user.week, null);
  S.setWeekDay(0, { active: first.active });
  assert.equal(S.state.user.week, null);
  assert.equal(S.weekCustom.value, false);
  S.setWeekDay(3, { cheat: !origin(S)[3].cheat });
  assert.equal(S.resetWeek(), true);
  assert.deepEqual(S.week.value.map(({ active, cheat }) => ({ active, cheat })), origin(S));
  assert.equal(S.resetWeek(), false);
});

test('semaine personnalisée : enregistrée, relue après rechargement ; le planning existant n\'est pas modifié', async () => {
  memory.clear();
  const S = await boot();
  S.saveProfile({ ...FICTIVE });
  assert.equal(S.generatePlan(), true);
  const snap = JSON.stringify(S.state.plan);
  S.setWeekDay(4, { active: 1700 });
  S.setWeekDay(4, { cheat: true });
  assert.equal(JSON.stringify(S.state.plan), snap, 'le planning ne bouge pas quand la semaine type change');
  await nextTick();
  const T = await boot();
  assert.deepEqual(T.week.value[4], { label: T.week.value[4].label, active: 1700, cheat: true });
  assert.equal(JSON.stringify(T.state.plan), snap);
});

test('« Ma journée » : setMyDayActive (entier borné, texte accepté) et setMyDayCheat ; la cible suit sans rechargement', async () => {
  memory.clear();
  const S = await boot();
  S.saveProfile({ ...FICTIVE });
  S.setMyDayActive(500);
  assert.equal(S.state.day.active, 500);
  const t0 = S.dayTarget.value.kcal;
  S.setMyDayActive('1000');
  assert.equal(S.state.day.active, 1000);
  assert.ok(S.dayTarget.value.kcal > t0, 'plus de calories actives : cible plus haute');
  S.setMyDayActive(-3);
  assert.equal(S.state.day.active, 0);
  S.setMyDayActive('');
  assert.equal(S.state.day.active, 0, 'champ vidé : 0');
  S.setMyDayActive(10 ** 7);
  assert.equal(S.state.day.active, S.config.value.activity.max);
  S.setMyDayCheat(true);
  assert.equal(S.state.day.cheat, true);
  S.setMyDayCheat('x');
  assert.equal(S.state.day.cheat, false);
});

test('setPlanDayActive / setPlanDayCheat : regénèrent le jour seul, annulables d\'un niveau, sans planning rien ne se passe', async () => {
  memory.clear();
  const S = await boot();
  assert.equal(S.setPlanDayActive(0, 900), false, 'pas de planning');
  assert.equal(S.setPlanDayCheat(0, true), false, 'pas de planning');
  S.saveProfile({ ...FICTIVE });
  S.generatePlan();
  const before = JSON.parse(JSON.stringify(S.state.plan));
  assert.equal(S.setPlanDayActive(1, 1400), true);
  assert.equal(S.state.plan.days[1].active, 1400);
  assert.deepEqual(S.state.plan.days.filter((_, i) => i !== 1).map((d) => d.meals), before.days.filter((_, i) => i !== 1).map((d) => d.meals), 'les autres jours gardent leurs repas');
  assert.match(S.state.planUndo.label, /^changement des calories actives du /);
  assert.equal(S.undoPlan(), true);
  assert.deepEqual(S.state.plan, before);
  // petit écart : les repas du jour sont gardés (seule l'activité change), annulable
  const small = JSON.parse(JSON.stringify(S.state.plan));
  assert.equal(S.setPlanDayActive(3, small.days[3].active + 10), true);
  assert.equal(S.state.plan.days[3].active, small.days[3].active + 10);
  assert.deepEqual(S.state.plan.days[3].meals, small.days[3].meals);
  assert.equal(S.state.plan.days[3].seed, small.days[3].seed);
  assert.equal(S.undoPlan(), true);
  assert.deepEqual(S.state.plan, small);
  assert.equal(S.setPlanDayCheat(2, !before.days[2].cheat), true);
  assert.equal(S.state.plan.days[2].cheat, !before.days[2].cheat);
  assert.match(S.state.planUndo.label, /^cheat meal du /);
  assert.equal(S.planView.value.days[2].cheat, !before.days[2].cheat);
  S.undoPlan();
  assert.deepEqual(S.state.plan, before);
});

test('loadDay (planning → « Ma journée ») : copie les calories actives, le cheat meal et les repas ; le facteur du jour s\'applique', async () => {
  memory.clear();
  const S = await boot();
  S.saveProfile({ ...FICTIVE });
  S.generatePlan();
  for (const i of [0, 2, 5]) {
    assert.equal(S.addPlanDayToMyDay(i), true);
    const d = S.planView.value.days[i];
    assert.equal(S.state.day.active, d.active);
    assert.equal(S.state.day.cheat, d.cheat);
    assert.ok(S.state.day.items.length > 0);
  }
});
