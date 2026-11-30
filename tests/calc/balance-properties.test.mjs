// tests/calc/balance-properties.test.mjs : propriétés de balanceWeek sur 500 semaines aléatoires reproductibles (les sept invariants de la spécification).
// Générateur congruentiel local : ni Math.random, ni import du Planificateur. Les valeurs de référence sont dans balance.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { balanceParams, balanceWeek, restKcal } from '../../src/calc.js';
import { FICTIVE, FICTIVE_F, FICTIVE_LEGER, FICTIVE_LOURD, world } from '../helpers.mjs';

const EPS = 1e-6;
const sum = (list) => list.reduce((a, b) => a + b, 0);

/** Générateur congruentiel (Numerical Recipes) : suite reproductible de flottants dans [0, 1[. */
function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}

/** Semaine aléatoire : calories actives de 0 à 2 500 par pas de 25, 0 à 3 jours de cheat meal, plafond de coupe et taux de bonus tirés dans les listes de la spécification. */
function randomWeek(rnd, rests, base, n = 7) {
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const cheat = new Set();
  for (let k = Math.min(n, Math.floor(rnd() * 4)); cheat.size < k;) cheat.add(Math.floor(rnd() * n));
  const days = Array.from({ length: n }, (_, i) => ({ active: Math.floor(rnd() * 101) * 25, cheat: cheat.has(i) }));
  return { days, rest: pick(rests), params: { ...base, cutCap: pick([0.15, 0.2, 0.3]), rate: pick([0, 0.1]) } };
}

test('500 semaines aléatoires : les sept invariants du budget (et leurs corollaires)', async () => {
  const { config } = await world();
  const rests = [FICTIVE, FICTIVE_F, FICTIVE_LEGER, FICTIVE_LOURD].map((p) => restKcal(p, config.calc));
  const base = balanceParams(config);
  const rnd = lcg(20240601);
  let withUnrepaid = 0;
  let withBonus = 0;
  for (let w = 0; w < 500; w++) {
    const { days, rest, params } = randomWeek(rnd, rests, base, w < 400 ? 7 : 2 + (w % 9)); // 400 semaines de 7 jours, 100 de 2 à 10 jours
    const r = balanceWeek(days, rest, params);
    const at = `semaine ${w} ${JSON.stringify({ rest, params, days })}`;
    const room = days.map((d) => (d.cheat ? 0 : params.cutCap * rest));
    const n = days.length;

    // (1) Σ budgets = Σ dépenses + non remboursé
    assert.ok(Math.abs(r.week.budgetTotal - (r.week.expenditureTotal + r.week.unrepaid)) < EPS, `(1) ${at}`);
    assert.ok(Math.abs(r.week.repaid + r.week.unrepaid - r.week.surplus) < EPS && r.week.unrepaid >= 0, `repaid + unrepaid = S ${at}`);
    // (2) 0 ≤ coupe ≤ capacité ; le surplus est toujours ≥ 0, jour par jour
    r.days.forEach((d, i) => {
      assert.ok(d.cut >= 0 && d.cut <= room[i] + EPS, `(2) jour ${i} ${at}`);
      assert.ok(d.surplus >= 0 && Math.abs(d.surplus - (d.demand - d.expenditure)) < EPS, `surplus jour ${i} ${at}`);
    });
    // (3) coupes égales entre jours non saturés (capacités égales : tous les jours sans cheat meal coupent autant) ; saturés si du surplus reste
    const open = r.days.filter((d, i) => !days[i].cheat);
    for (const d of open) assert.ok(Math.abs(d.cut - open[0].cut) < EPS, `(3) ${at}`);
    if (r.week.unrepaid > EPS) r.days.forEach((d, i) => assert.ok(Math.abs(d.cut - room[i]) < EPS, `(3) saturation ${at}`));
    // (4) budget d'un jour de cheat meal = sa demande, sans coupe ni bonus
    r.days.forEach((d, i) => { if (days[i].cheat) assert.ok(d.budget === d.demand && d.cut + d.bonus + d.take === 0, `(4) jour ${i} ${at}`); });
    // (5) Σ bonus = Σ repris ; un bonus ne dépasse jamais le plafond, ne touche jamais un cheat meal ni la veille d'un cheat meal
    assert.ok(Math.abs(sum(r.days.map((d) => d.bonus)) - sum(r.days.map((d) => d.take))) < EPS, `(5) ${at}`);
    r.days.forEach((d, i) => {
      const next = (i + 1) % n;
      assert.ok(d.bonus <= params.maxKcal + EPS && d.take <= params.maxKcal + EPS, `plafond du bonus ${at}`);
      if (days[i].cheat) assert.equal(d.bonus + d.take, 0, `bonus sur un cheat meal ${at}`);
      if (days[next].cheat) assert.equal(d.bonus, 0, `bonus avant un cheat meal ${at}`);
      assert.ok(d.cut + d.take <= room[i] + EPS && d.budget >= d.demand - room[i] - EPS, `budget ≥ demande − plafond de coupe, jour ${i} ${at}`);
    });
    // (6) monotonie : ajouter des calories actives à un jour sans cheat meal n'augmente jamais le non remboursé
    const free = days.map((d, i) => (d.cheat ? -1 : i)).filter((i) => i >= 0);
    if (free.length) {
      const more = days.map((d) => ({ ...d }));
      more[free[Math.floor(rnd() * free.length)]].active += (1 + Math.floor(rnd() * 40)) * 25;
      assert.ok(balanceWeek(more, rest, params).week.unrepaid <= r.week.unrepaid + EPS, `(6) ${at}`);
    }
    // (7) taux 0 : aucun bonus, budget = demande − coupe
    if (params.rate === 0) r.days.forEach((d) => assert.ok(d.bonus + d.take === 0 && Math.abs(d.budget - (d.demand - d.cut)) < EPS, `(7) ${at}`));
    if (r.week.unrepaid > 0) withUnrepaid++;
    if (sum(r.days.map((d) => d.bonus)) > 0) withBonus++;
  }
  assert.ok(withUnrepaid > 20 && withBonus > 50, `le tirage doit couvrir les deux cas (${withUnrepaid} non remboursés, ${withBonus} avec bonus)`);
});

test('le générateur est reproductible ; les semaines tirées couvrent 0 à 3 cheat meals', () => {
  const draw = (seed) => { const rnd = lcg(seed); return Array.from({ length: 30 }, () => randomWeek(rnd, [2000], { cheatKcal: 3000, fromActive: 1000, maxKcal: 250 }).days); };
  assert.deepEqual(draw(7), draw(7));
  assert.notDeepEqual(draw(7), draw(8));
  const counts = new Set(draw(7).flatMap((w) => [w.filter((d) => d.cheat).length]));
  assert.deepEqual([...counts].sort(), ['0', '1', '2', '3'].map(Number));
  for (const w of draw(7)) for (const d of w) assert.ok(d.active % 25 === 0 && d.active >= 0 && d.active <= 2500);
});
