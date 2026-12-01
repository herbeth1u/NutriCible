// tests/week.test.mjs : semaine type { label, active, cheat } (data/days.json), semaine de l'utilisateur et bilan hebdomadaire (lot 3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { WEEK_LENGTH, effectiveWeek, normalizeUserWeek, weekPlan } from '../src/week.js';
import { FICTIVE, near, world } from './helpers.mjs';

const LABELS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const BASE = LABELS.map((label, i) => ({ label, active: [375, 375, 375, 375, 0, 1500, 0][i], cheat: i === 2 }));
const mine = (over = {}) => BASE.map(({ active, cheat }, i) => ({ active, cheat, ...(over[i] ?? {}) }));

test('semaine type du projet : 7 jours, lundi à dimanche, calories actives entières, un seul jour de cheat meal', async () => {
  const w = await world();
  assert.equal(WEEK_LENGTH, 7);
  assert.deepEqual(w.days.week.map((x) => x.label), LABELS);
  assert.deepEqual(w.days.week, BASE);
  assert.equal(w.days.week.filter((x) => x.cheat).length, 1);
});

test('effectiveWeek : sans choix (null ou absent), la semaine d\'origine, en copie', () => {
  assert.deepEqual(effectiveWeek(BASE, null), BASE);
  assert.deepEqual(effectiveWeek(BASE, undefined), BASE);
  const eff = effectiveWeek(BASE, null);
  eff[0].active = 999;
  assert.equal(BASE[0].active, 375, 'la semaine d\'origine n\'est pas modifiée');
});

test('effectiveWeek : le choix de l\'utilisateur l\'emporte jour par jour, les libellés restent ceux d\'origine', () => {
  const eff = effectiveWeek(BASE, mine({ 0: { active: 1500 }, 2: { cheat: false }, 6: { cheat: true } }));
  assert.deepEqual(eff.map((x) => x.label), LABELS);
  assert.deepEqual(eff.map((x) => [x.active, x.cheat]), [[1500, false], [375, false], [375, false], [375, false], [0, false], [1500, false], [0, true]]);
});

test('effectiveWeek : entrée invalide → repli sur le jour d\'origine ; active arrondi et borné, cheat booléen strict', () => {
  const user = [{ active: 'x' }, null, 3, { cheat: true }, { active: -40, cheat: 'oui' }, { active: 99999, cheat: true }, { active: 749.6 }];
  const eff = effectiveWeek(BASE, user, { activeMax: 6000 });
  assert.deepEqual(eff[0], BASE[0]);
  assert.deepEqual(eff[1], BASE[1]);
  assert.deepEqual(eff[2], BASE[2]);
  assert.deepEqual(eff[3], BASE[3], 'sans calories actives numériques : l\'entrée d\'origine');
  assert.deepEqual(eff[4], { label: 'Vendredi', active: 0, cheat: false }, 'négatif : 0 ; cheat non booléen : faux');
  assert.deepEqual(eff[5], { label: 'Samedi', active: 6000, cheat: true }, 'plafond activity.max');
  assert.deepEqual(eff[6], { label: 'Dimanche', active: 750, cheat: false });
});

test('effectiveWeek : une liste de longueur différente de 7, ou qui n\'est pas une liste, est ignorée', () => {
  for (const bad of [[], [{ active: 1 }], mine().slice(0, 6), [...mine(), { active: 0, cheat: false }], 'x', { 0: { active: 1 } }, 7]) assert.deepEqual(effectiveWeek(BASE, bad), BASE, JSON.stringify(bad));
});

test('normalizeUserWeek : null quand la semaine choisie est celle d\'origine, sinon la liste revalidée (7 { active, cheat } sans libellé)', () => {
  assert.equal(normalizeUserWeek(BASE, null), null);
  assert.equal(normalizeUserWeek(BASE, mine()), null, 'choix égal au défaut : stocker null');
  assert.equal(normalizeUserWeek(BASE, [{ active: 'x' }, ...mine().slice(1)]), null, 'entrée invalide : retombe sur le défaut');
  assert.equal(normalizeUserWeek(BASE, mine().slice(0, 5)), null, 'longueur invalide');
  const custom = mine({ 0: { active: 1500 } });
  assert.deepEqual(normalizeUserWeek(BASE, custom), custom);
  assert.deepEqual(Object.keys(normalizeUserWeek(BASE, custom)[0]), ['active', 'cheat']);
  assert.deepEqual(normalizeUserWeek(BASE, [{ active: 1500, cheat: 'x' }, ...mine().slice(1)])[0], { active: 1500, cheat: false });
});

test('weekPlan : null tant que le profil est incomplet', async () => {
  const w = await world();
  assert.equal(weekPlan(BASE, { sex: '', age: null, heightCm: null, weightKg: null }, w.config), null);
});

test('weekPlan : somme des budgets = somme des dépenses + surplus non remboursé, cheat meal à sa demande, jamais de coupe le jour du cheat meal', async () => {
  const w = await world();
  const wp = weekPlan(BASE, FICTIVE, w.config);
  assert.equal(wp.rows.length, 7);
  near(assert, wp.week.budgetTotal, wp.week.expenditureTotal + wp.week.unrepaid, 1e-6);
  near(assert, wp.week.expenditureTotal, wp.rows.reduce((a, r) => a + r.expenditure, 0), 1e-6);
  const cheat = wp.rows[2];
  assert.equal(cheat.cheat, true);
  assert.equal(cheat.demand, Math.max(w.config.cheat.kcal, cheat.expenditure));
  assert.equal(cheat.cut, 0);
  near(assert, cheat.budget, cheat.demand, 1e-6);
  for (const r of wp.rows.filter((x) => !x.cheat)) assert.ok(r.cut >= 0 && r.cut <= w.config.balance.cutCap * 2076 + 1e-6, `${r.label} : coupe plafonnée`);
  assert.equal(wp.week.unrepaid, 0, 'la semaine d\'origine est entièrement remboursée');
  assert.ok(wp.week.surplus > 0);
  near(assert, wp.week.repaid, wp.week.surplus, 1e-6);
});

test('weekPlan : une semaine personnalisée se recalcule ; sans cheat meal, aucun surplus ; deux cheat meals, plus de surplus', async () => {
  const w = await world();
  const none = weekPlan(effectiveWeek(BASE, mine({ 2: { cheat: false } })), FICTIVE, w.config);
  assert.equal(none.week.surplus, 0);
  assert.ok(none.rows.every((r) => r.cut === 0));
  near(assert, none.week.budgetTotal, none.week.expenditureTotal, 1e-6);
  const base = weekPlan(BASE, FICTIVE, w.config);
  const two = weekPlan(effectiveWeek(BASE, mine({ 4: { cheat: true } })), FICTIVE, w.config);
  assert.ok(two.week.surplus > base.week.surplus);
});

test('weekPlan : relever les calories actives d\'un jour sans cheat meal n\'augmente jamais le surplus non remboursé', async () => {
  const w = await world();
  for (const i of [0, 1, 3, 4, 5, 6]) {
    let prev = null;
    for (const a of [0, 375, 750, 1125, 1500, 2250, 3000]) {
      const wp = weekPlan(effectiveWeek(BASE, mine({ [i]: { active: a } })), FICTIVE, w.config);
      if (prev !== null) assert.ok(wp.week.unrepaid <= prev + 1e-6, `jour ${i}, ${a} kcal actives : ${wp.week.unrepaid} > ${prev}`);
      prev = wp.week.unrepaid;
    }
  }
});
