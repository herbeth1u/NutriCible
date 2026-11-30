// tests/calc/balance.test.mjs : valeurs de référence de la spécification (semaines A, A0, B, B2, C, D, quatre profils fictifs, ±1 kcal) et cas limites.
// Propriétés sur semaines aléatoires : balance-properties.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { balanceParams, balanceWeek, consumeActive, restKcal } from '../../src/calc.js';
import { FICTIVE, FICTIVE_F, FICTIVE_LEGER, FICTIVE_LOURD, near, world } from '../helpers.mjs';

// Semaines Lundi à Dimanche : calories actives et jours de cheat meal (0 = Lundi).
const week = (active, cheat = []) => active.map((a, i) => ({ active: a, cheat: cheat.includes(i) }));
const A = [375, 375, 375, 375, 0, 1500, 375];
const WEEKS = {
  A: week(A, [2]),
  A0: week([375, 375, 375, 375, 0, 375, 0], [2]),
  B: week([375, 375, 375, 375, 0, 1125, 375], [2]),
  B2: week([375, 1125, 375, 375, 0, 1125, 375], [2]),
  C: week([0, 1125, 375, 0, 375, 1500, 0], [5]),
  D: week(A),
};
// Profil, repos, capacité de coupe à 20 % ; semaine A : S, coupe par jour, bonus du vendredi (= repris le samedi), budgets Lun…Dim.
const PROFILES = [
  ['Homme', FICTIVE, 2076, 415, 549, 92, 150, [2360, 2360, 3000, 2360, 2135, 3335, 2360]],
  ['Femme', FICTIVE_F, 1524, 305, 1101, 183, 121, [1716, 1716, 3000, 1716, 1462, 2719, 1716]],
  ['Léger', FICTIVE_LEGER, 1391, 278, 1234, 206, 72, [1560, 1560, 3000, 1560, 1258, 2613, 1560]],
  ['Lourd', FICTIVE_LOURD, 2421, 484, 204, 34, 150, [2762, 2762, 3000, 2762, 2537, 3737, 2762]],
];
// Bonus reçu de la semaine : Homme, Femme, Léger, Lourd.
const BONUS = { A0: [0, 0, 0, 0], B: [113, 113, 72, 113], B2: [225, 225, 145, 225], C: [113, 113, 113, 113], D: [150, 150, 150, 150] };
// Bonus du vendredi selon les calories actives du samedi (semaine A).
const SAT = [750, 1000, 1250, 1500, 2000, 2500];
const SAT_BONUS = [[0, 100, 125, 150, 200, 250], [0, 100, 121, 121, 121, 121], [0, 72, 72, 72, 72, 72], [0, 100, 125, 150, 200, 250]];

const within = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1, `${msg} : ${a} ≠ ${b} (±1)`);
const sum = (list) => list.reduce((a, b) => a + b, 0);

test('balanceParams lit config.json', async () => {
  const { config } = await world();
  assert.deepEqual(balanceParams(config), { cheatKcal: 3000, cutCap: 0.2, rate: 0.1, fromActive: 1000, maxKcal: 250 });
});

test('semaine A : surplus, coupes, bonus du vendredi repris le samedi, budgets, rien de non remboursé', async () => {
  const { config } = await world();
  const params = balanceParams(config);
  for (const [name, p, repos, capacity, S, cut, bonus, budgets] of PROFILES) {
    const rest = restKcal(p, config.calc);
    within(rest, repos, `${name} repos`);
    within(0.2 * rest, capacity, `${name} capacité de coupe`);
    const r = balanceWeek(WEEKS.A, rest, params);
    within(r.week.surplus, S, `${name} S`);
    r.days.forEach((d, i) => {
      within(d.budget, budgets[i], `${name} budget ${i}`);
      if (i !== 2) within(d.cut, cut, `${name} coupe ${i}`);
    });
    assert.equal(r.days[2].cut, 0, 'pas de coupe le jour du cheat meal');
    within(r.days[4].bonus, bonus, `${name} bonus reçu le vendredi`);
    within(r.days[5].take, bonus, `${name} bonus repris le samedi`);
    assert.equal(sum(r.days.map((d) => d.bonus)), r.days[4].bonus, 'un seul bonus dans la semaine');
    assert.equal(r.week.unrepaid, 0);
    assert.equal(r.week.repaid, r.week.surplus);
    near(assert, r.week.budgetTotal, r.week.expenditureTotal);
    near(assert, r.week.expenditureTotal, sum(WEEKS.A.map((d) => rest + d.active)));
  }
  const homme = balanceWeek(WEEKS.A, restKcal(FICTIVE, config.calc), params);
  within(homme.week.expenditureTotal, 17907, 'Σ dépenses du profil homme');
});

test('semaines A0, B, B2, C, D : bonus reçu, surplus non remboursé nul à 20 % comme à 15 %', async () => {
  const { config } = await world();
  for (const cutCap of [0.2, 0.15]) {
    const params = { ...balanceParams(config), cutCap };
    for (const [name, p] of PROFILES.map((x) => [x[0], x[1]])) {
      const rest = restKcal(p, config.calc);
      for (const [key, w] of Object.entries(WEEKS)) {
        const r = balanceWeek(w, rest, params);
        assert.equal(r.week.unrepaid, 0, `${key} ${name} ${cutCap}`);
        near(assert, r.week.budgetTotal, r.week.expenditureTotal);
        if (cutCap === 0.2 && BONUS[key]) within(sum(r.days.map((d) => d.bonus)), BONUS[key][PROFILES.findIndex((x) => x[0] === name)], `${key} ${name} bonus`);
      }
    }
  }
});

test('semaine C : cheat meal le jour de la longue, bonus du mardi versé le lundi ; surplus du léger seulement', async () => {
  const { config } = await world();
  const params = balanceParams(config);
  PROFILES.forEach(([name, p], k) => {
    const r = balanceWeek(WEEKS.C, restKcal(p, config.calc), params);
    within(r.days[0].bonus, 113, `${name} bonus du lundi`);
    within(r.days[1].take, 113, `${name} repris le mardi`);
    assert.equal(r.days[5].bonus + r.days[5].take, 0, 'la longue porte le cheat meal : ni reçu ni donné');
    if (k === 2) { // léger : dépense du samedi 2 891 < 3 000
      within(r.days[5].expenditure, 2891, 'dépense du samedi');
      within(r.week.surplus, 109, 'surplus');
      within(r.days[0].cut, 18, 'coupe');
    } else assert.equal(r.week.surplus, 0, `${name} : dépense du samedi > 3 000`);
  });
});

test('cheat meal avec 1 500 kcal actives : dépense, kcal à ajouter, calories actives qui le consomment', async () => {
  const { config } = await world();
  const params = balanceParams(config);
  const expected = [[3576, 576, 924], [3024, 24, 1476], [2891, null, 1609], [3921, 921, 579]];
  PROFILES.forEach(([name, p], k) => {
    const rest = restKcal(p, config.calc);
    const d = balanceWeek(WEEKS.C, rest, params).days[5];
    const [exp, add, consume] = expected[k];
    within(d.expenditure, exp, `${name} dépense`);
    if (add === null) assert.ok(d.surplus > 100 && d.demand === 3000, `${name} : surplus de ${d.surplus}`);
    else within(d.expenditure - 3000, add, `${name} à ajouter`);
    within(consumeActive(rest, 3000), consume, `${name} consommer`);
  });
  assert.equal(consumeActive(3500, 3000), 0);
});

test('monotonie (semaine A) : calories actives du samedi de 0 à 2 500, bonus reçu du vendredi', async () => {
  const { config } = await world();
  const params = balanceParams(config);
  PROFILES.forEach(([name, p], k) => {
    const rest = restKcal(p, config.calc);
    for (let a = 0; a <= 2500; a += 25) assert.equal(balanceWeek(week([375, 375, 375, 375, 0, a, 375], [2]), rest, params).week.unrepaid, 0, `${name} ${a}`);
    SAT.forEach((a, m) => within(balanceWeek(week([375, 375, 375, 375, 0, a, 375], [2]), rest, params).days[4].bonus, SAT_BONUS[k][m], `${name} bonus à ${a}`));
  });
});

test('cas limites : sans cheat meal, 7 cheat meals, dépense > 3 000, cheatKcal ≠ 3 000', async () => {
  const { config } = await world();
  const params = balanceParams(config);
  const rest = restKcal(FICTIVE, config.calc);
  const none = balanceWeek(week(A), rest, params); // le bonus déplace des kcal sans changer le total
  assert.deepEqual([none.week.surplus, none.week.unrepaid, sum(none.days.map((d) => d.cut))], [0, 0, 0]);
  none.days.forEach((d, i) => { if (i !== 4 && i !== 5) near(assert, d.budget, d.expenditure); });
  near(assert, none.days[4].budget, rest + 150);
  near(assert, none.days[5].budget, rest + 1500 - 150);

  const all = balanceWeek(week(A, [0, 1, 2, 3, 4, 5, 6]), rest, params); // aucune marge
  near(assert, all.week.unrepaid, all.week.surplus);
  assert.equal(all.week.repaid, 0);
  all.days.forEach((d) => { assert.equal(d.cut + d.bonus + d.take, 0); assert.equal(d.budget, d.demand); });

  const big = balanceWeek(week(A, [5]), rest, params); // dépense du samedi > 3 000
  assert.deepEqual([big.days[5].demand, big.days[5].surplus, big.week.surplus], [rest + 1500, 0, 0]);

  const k = (kcal) => balanceWeek([{ active: 375, cheat: true, cheatKcal: kcal }, ...week([0, 0, 0, 0, 0, 0])], rest, params);
  near(assert, k(2500).week.surplus, 2500 - (rest + 375));
  near(assert, k(3500).week.surplus, 3500 - (rest + 375));
  assert.equal(k(undefined).days[0].demand, 3000, 'sans cheatKcal : config.cheat.kcal');
  assert.equal(k(NaN).days[0].demand, 3000);
  assert.equal(k(-1).days[0].demand, 3000);
  assert.equal(balanceWeek(week([0, 0]), rest, params).days[0].demand, rest);
});

test('cas limites : sorties consécutives, semaine circulaire, cheat meal voisin de la sortie', async () => {
  const { config } = await world();
  const params = balanceParams(config);
  const rest = restKcal(FICTIVE, config.calc);
  const two = balanceWeek(week([375, 375, 375, 375, 0, 1500, 1500], [2]), rest, params); // deux longues : chacune donne à sa veille
  assert.deepEqual(two.days.map((d) => Math.round(d.bonus)), [0, 0, 0, 0, 150, 150, 0]);
  assert.deepEqual(two.days.map((d) => Math.round(d.take)), [0, 0, 0, 0, 0, 150, 150]);
  near(assert, two.days[5].budget, two.days[5].demand - two.days[5].cut); // reçoit le bonus de la seconde et rend le sien

  const mon = balanceWeek(week([1500, 0, 0, 0, 0, 0, 0]), rest, params); // veille du lundi : dimanche
  assert.deepEqual([mon.days[6].bonus, mon.days[0].take], [150, 150]);
  const sun = balanceWeek(week([0, 0, 0, 0, 0, 0, 1500]), rest, params);
  assert.deepEqual([sun.days[5].bonus, sun.days[6].take], [150, 150]);

  for (const cheat of [[4], [5], [4, 5]]) { // cheat meal la veille et/ou le jour de la sortie : aucun bonus
    const r = balanceWeek(week([0, 0, 0, 0, 0, 1500, 0], cheat), rest, params);
    assert.equal(sum(r.days.map((d) => d.bonus + d.take)), 0, `cheat ${cheat}`);
  }
  assert.equal(sum(balanceWeek(week([0, 0, 0, 0, 0, 999, 0]), rest, params).days.map((d) => d.bonus)), 0, '999 < fromActive');
  assert.equal(balanceWeek(week([0, 0, 0, 0, 0, 1000, 0]), rest, params).days[4].bonus, 100, '1 000 : seuil atteint');
});

test('cas limites : rate = 0, maxKcal = 0, capacité de la sortie épuisée, plafond de coupe nul', async () => {
  const { config } = await world();
  const params = balanceParams(config);
  const rest = restKcal(FICTIVE_LEGER, config.calc);
  for (const off of [{ rate: 0 }, { maxKcal: 0 }]) {
    const r = balanceWeek(week(A, [2]), rest, { ...params, ...off });
    assert.equal(sum(r.days.map((d) => d.bonus + d.take)), 0);
    r.days.forEach((d) => near(assert, d.budget, d.demand - d.cut));
  }
  const two = balanceWeek(week(A, [2, 3]), rest, params); // deux cheat meals : coupes saturées, bonus à 0
  assert.equal(two.days[5].bonus + two.days[4].bonus + two.days[5].take, 0);
  assert.ok(two.week.unrepaid > 0);
  near(assert, two.week.unrepaid, two.week.surplus - 5 * 0.2 * rest);
  const nil = balanceWeek(week(A, [2]), rest, { ...params, cutCap: 0 }); // aucune capacité : tout reste non remboursé
  near(assert, nil.week.unrepaid, nil.week.surplus);
});

test('entrées invalides : repos non valide ou moins de 2 jours (TypeError), calories actives négatives ou non finies (lues comme 0)', async () => {
  const { config } = await world();
  const params = balanceParams(config);
  for (const bad of [0, -5, NaN, Infinity, null, undefined, '2000']) assert.throws(() => balanceWeek(WEEKS.A, bad, params), TypeError, String(bad));
  assert.throws(() => balanceWeek([], 2000, params), TypeError);
  assert.throws(() => balanceWeek(week([375]), 2000, params), TypeError);
  assert.throws(() => balanceWeek(null, 2000, params), TypeError);
  for (const bad of [-100, NaN, Infinity, undefined, '375']) {
    const r = balanceWeek([{ active: bad, cheat: false }, { active: 0, cheat: false }], 2000, params);
    assert.deepEqual(r.days.map((d) => d.expenditure), [2000, 2000], String(bad));
  }
  assert.equal(balanceWeek([{ active: 0, cheat: 'oui' }, { active: 0, cheat: 1 }], 2000, params).week.surplus, 0, 'cheat : booléen strict');
  assert.equal(balanceWeek(week([0, 1500]), 2000, params).days[0].bonus, 150, 'une semaine de 2 jours est circulaire');
});
