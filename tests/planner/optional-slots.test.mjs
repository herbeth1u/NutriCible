import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { FICTIVE, FICTIVE_F, plannerCtx, world } from '../helpers.mjs';

const PROFILES = {
  homme: FICTIVE,
  femme: FICTIVE_F,
  léger: { ...FICTIVE_F, weightKg: 52, heightCm: 160 },
  lourd: { ...FICTIVE, weightKg: 95, heightCm: 190, age: 25 },
  aucun: null,
};
const SEEDS = Array.from({ length: 30 }, (_, i) => i * 7919 + 1);
const COLLATION = 'Collation';
const RECUP = 'Récupération';
const EFFORT = "Pendant l'effort";
const slotsOfDay = (day) => day.meals.map(([slot]) => slot);
const sorted = (list) => [...list].sort();
/** Semaine dont les 7 jours ont le même type (échantillon large d'un type de journée). */
const uniform = (ctx, seed, type) => P.generateWeek(ctx, { seed, dayTypes: Array(7).fill(type) });
const withPlanner = (ctx, patch) => ({ ...ctx, config: { ...ctx.config, planner: { ...ctx.config.planner, ...patch } } });
/** Part des jours (types uniformes, deux profils) où `slot` est présent. */
function presence(ctx, type, slot, seeds = SEEDS) {
  let n = 0;
  let on = 0;
  for (const seed of seeds) for (const d of uniform(ctx, seed, type).days) { n += 1; if (slotsOfDay(d).includes(slot)) on += 1; }
  return on / n;
}

test('optionalSlots : collation partout, récupération et effort seulement les jours de sortie courte, jamais un jour fixe', async () => {
  const w = await world();
  const of = (id) => sorted(P.optionalSlots(w.config, P.dayTypeOf(w.config, id)));
  for (const id of ['courte', 'veille-plaisir', 'lendemain-plaisir']) assert.deepEqual(of(id), sorted([COLLATION, RECUP, EFFORT]), id);
  for (const id of ['moyenne', 'longue', 'repos', 'dimanche', 'veille-longue']) assert.deepEqual(of(id), [COLLATION], `${id} : récupération et effort restent obligatoires`);
  assert.deepEqual(of('cheat'), []);
  const noBlock = { ...w.config, planner: { ...w.config.planner, optional: undefined } };
  assert.deepEqual(P.optionalSlots(noBlock, P.dayTypeOf(w.config, 'courte')), [], 'sans bloc optional : aucun créneau optionnel');
});

test('les créneaux obligatoires ne sont jamais omis, un jour fixe est inchangé (semaine type et types uniformes)', async () => {
  const w = await world();
  for (const [name, profile] of Object.entries(PROFILES)) {
    const ctx = plannerCtx(w, profile);
    for (const seed of SEEDS) {
      const plans = [P.generateWeek(ctx, { seed }), ...['moyenne', 'longue', 'courte', 'repos'].map((t) => uniform(ctx, seed, t))];
      for (const plan of plans) {
        for (const d of plan.days) {
          const dt = P.dayTypeOf(w.config, d.dayType);
          const planned = P.slotsFor(w.config, dt);
          const optional = P.optionalSlots(w.config, dt);
          const have = slotsOfDay(d);
          for (const s of planned) if (!optional.includes(s)) assert.equal(have.filter((x) => x === s).length, 1, `${name}, graine ${seed}, ${d.dayType} : « ${s} » obligatoire`);
          for (const s of have) assert.ok(planned.includes(s), `${name}, graine ${seed} : créneau inattendu « ${s} »`);
          if (P.isFixedType(w.config, d.dayType)) assert.deepEqual(have, ['Repas plaisir']);
          assert.deepEqual(d.removed, [], 'un créneau omis n\'est pas un repas retiré');
        }
      }
    }
  }
});

test('chaque créneau optionnel de sortie courte est présent et absent au moins une fois ; l\'ordre de priorité fixe lequel saute en premier', async () => {
  const w = await world();
  const { priority } = w.config.planner.optionalLast;
  const states = { [COLLATION]: new Set(), [RECUP]: new Set(), [EFFORT]: new Set() };
  const kinds = new Set();
  for (const [, profile] of Object.entries(PROFILES).filter(([, p]) => p)) {
    const ctx = plannerCtx(w, profile);
    for (const seed of SEEDS) {
      for (const d of uniform(ctx, seed, 'courte').days) {
        const have = new Set(slotsOfDay(d));
        for (const s of Object.keys(states)) states[s].add(have.has(s));
        kinds.add(priority.map((s) => (have.has(s) ? '1' : '0')).join(''));
      }
    }
  }
  for (const [s, set] of Object.entries(states)) assert.equal(set.size, 2, `« ${s} » est présent et absent au moins une fois`);
  // les combinaisons sont imbriquées par la priorité (la marge se réduit à chaque créneau posé) : tout n'est pas possible, mais plus d'une combinaison existe
  assert.ok(kinds.size >= 4, `au moins 4 combinaisons observées (${[...kinds].sort().join(', ')})`);
  assert.ok(kinds.has('111'), 'tous les créneaux présents est la combinaison la plus courante');
});

test('marge : un créneau optionnel tient dans goal × (1 + tol) − les kcal déjà tirées (obligatoires, puis priorité)', async () => {
  const w = await world();
  const { tol, priority } = w.config.planner.optionalLast;
  let checked = 0;
  for (const [name, profile] of Object.entries(PROFILES)) {
    const ctx = plannerCtx(w, profile);
    for (const seed of SEEDS) {
      const plan = P.generateWeek(ctx, { seed });
      const budgets = P.planBudgets(ctx, plan);
      plan.days.forEach((d, i) => {
        const dt = P.dayTypeOf(w.config, d.dayType);
        const optional = P.optionalSlots(w.config, dt);
        const goal = budgets?.[i] ?? ctx.reference?.[d.dayType] ?? null;
        if (!optional.length || !(goal > 0)) return;
        const kcal = (slot) => { const e = d.meals.find(([s]) => s === slot); return e ? ctx.mealIdx.get(e[1]).totals.kcal : null; };
        let drawn = d.meals.filter(([s]) => !optional.includes(s)).reduce((n, [, id]) => n + ctx.mealIdx.get(id).totals.kcal, 0);
        for (const slot of priority.filter((s) => optional.includes(s))) {
          const k = kcal(slot);
          if (k === null) continue;
          assert.ok(k <= goal * (1 + tol) - drawn + 1e-6, `${name}, graine ${seed}, ${d.dayType}, « ${slot} » : ${k.toFixed(0)} kcal pour une marge de ${(goal * (1 + tol) - drawn).toFixed(0)}`);
          drawn += k;
          checked += 1;
        }
      });
    }
  }
  assert.ok(checked > 200, `assez de créneaux optionnels vérifiés (${checked})`);
});

test('priorité : le créneau décidé en dernier est omis plus souvent que s\'il était décidé en premier', async () => {
  const w = await world();
  const ctx = plannerCtx(w, FICTIVE_F);
  const { priority } = ctx.config.planner.optionalLast;
  const opposite = withPlanner(ctx, { optionalLast: { ...ctx.config.planner.optionalLast, priority: [...priority].reverse() } });
  const first = priority[0];
  const last = priority[priority.length - 1];
  assert.ok(presence(ctx, 'courte', first) > presence(opposite, 'courte', first), `« ${first} », décidé en premier, a plus de marge`);
  assert.ok(presence(ctx, 'courte', last) < presence(opposite, 'courte', last), `« ${last} », décidé en dernier, a moins de marge`);
});

test('sans profil : sans référence aucune borne (tous les créneaux), avec une référence la marge s\'applique', async () => {
  const w = await world();
  const free = { ...plannerCtx(w, null), reference: null };
  for (const seed of SEEDS) {
    for (const d of P.generateWeek(free, { seed }).days) {
      const dt = P.dayTypeOf(w.config, d.dayType);
      assert.deepEqual(sorted(slotsOfDay(d)), sorted(P.slotsFor(w.config, dt)), `graine ${seed}, ${d.dayType}`);
    }
  }
  const base = plannerCtx(w, null);
  const small = { ...base, reference: Object.fromEntries(Object.entries(base.reference).map(([id, kcal]) => [id, kcal * 0.6])) };
  assert.ok(presence(small, 'courte', COLLATION) < 1, 'une référence basse borne la collation');
  assert.ok(presence(small, 'courte', COLLATION) < presence(free, 'courte', COLLATION), 'moins de collations qu\'en l\'absence de référence');
});
