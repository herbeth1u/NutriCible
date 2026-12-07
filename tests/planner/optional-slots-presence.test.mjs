// tests/planner/optional-slots-presence.test.mjs : chaque créneau optionnel est présent et absent au moins une fois ; la marge d'un créneau optionnel.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { plannerCtx, world } from '../helpers.mjs';
import { PROFILES, SEEDS, COLLATION, EFFORT, slotsOfDay, uniform } from './optional-slots-helpers.mjs';

test('chaque créneau optionnel d\'un jour à 375 kcal actives est présent et absent au moins une fois ; l\'ordre de priorité fixe lequel saute en premier', async () => {
  const w = await world();
  const { priority } = w.config.planner.optionalLast;
  const states = { [COLLATION]: new Set(), [EFFORT]: new Set() };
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
  assert.ok(kinds.size >= 3, `au moins 3 combinaisons observées (${[...kinds].sort().join(', ')})`);
  assert.ok(kinds.has('11'), 'tous les créneaux présents existe');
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
        const optional = P.optionalSlots(ctx, d);
        const goal = budgets?.[i] ?? w.config.planner.fallbackRestKcal + P.activeOf(d); // sans profil : repos générique + calories actives
        if (!optional.length || !(goal > 0)) return;
        const kcal = (slot) => { const e = d.meals.find(([s]) => s === slot); return e ? ctx.mealIdx.get(e[1]).totals.kcal : null; };
        let drawn = d.meals.filter(([s]) => !optional.includes(s)).reduce((n, [, id]) => n + ctx.mealIdx.get(id).totals.kcal, 0);
        for (const slot of priority.filter((s) => optional.includes(s))) {
          const k = kcal(slot);
          if (k === null) continue;
          assert.ok(k <= goal * (1 + tol) - drawn + 1e-6, `${name}, graine ${seed}, ${d.active} kcal actives, « ${slot} » : ${k.toFixed(0)} kcal pour une marge de ${(goal * (1 + tol) - drawn).toFixed(0)}`);
          drawn += k;
          checked += 1;
        }
      });
    }
  }
  assert.ok(checked > 200, `assez de créneaux optionnels vérifiés (${checked})`);
});
