import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { DAYS, FICTIVE, FICTIVE_F, plannerCtx, world, ordinaryWorld } from '../helpers.mjs';

const PROFILES = {
  homme: FICTIVE,
  femme: FICTIVE_F,
  léger: { ...FICTIVE_F, weightKg: 52, heightCm: 160 },
  lourd: { ...FICTIVE, weightKg: 95, heightCm: 190, age: 25 },
  'dépense saisie': { sex: '', age: null, heightCm: null, weightKg: 70, weightMinKg: null, weightMaxKg: null, restingKcal: 1650 },
  'sans profil': null,
};
const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 1);
const ids = (plan) => plan.days.flatMap((d) => d.meals.map(([, id]) => id));
/** Variété de la semaine : plafond par repas, jamais deux fois le même jour, plancher de repas distincts (hors jours fixes). */
function assertVariety(plan, config, where) {
  const v = config.planner.variety;
  const count = new Map();
  for (const d of plan.days) {
    assert.equal(new Set(d.meals.map(([, id]) => id)).size, d.meals.length, `${where} : un repas deux fois le ${d.label}`);
    for (const [, id] of d.meals) count.set(id, (count.get(id) ?? 0) + 1);
  }
  for (const [id, n] of count) assert.ok(n <= v.maxPerMeal, `${where} : ${id} ${n} fois`);
  const regular = plan.days.filter((d) => !d.cheat).flatMap((d) => d.meals.map(([, id]) => id));
  assert.ok(new Set(regular).size / regular.length >= v.minDistinctShare - 1e-9, `${where} : ${new Set(regular).size} repas distincts sur ${regular.length}`);
}
const codes = (view) => view.warnings.map((x) => x.code);
/** Contexte dont le bloc `planner.variety` est surchargé. */
const withVariety = (w, patch) => ({ ...w, config: { ...w.config, planner: { ...w.config.planner, variety: { ...w.config.planner.variety, ...patch } } } });
const shoppingLines = (view) => view.shopping.groups.reduce((n, g) => n + g.items.length, 0);

test('variété : budget de répétitions = floor((1 − part distincte minimale) × créneaux obligatoires de la semaine hors jour de cheat meal)', async () => {
  const w = await world();
  const slots = (ctx, days) => days.reduce((n, day) => {
    if (day.cheat) return n;
    return n + P.slotsFor(ctx, day).length - P.optionalSlots(ctx, day).length; // les créneaux optionnels ne comptent pas
  }, 0);
  const base = plannerCtx(w);
  const days = base.week;
  const n = slots(base, days);
  assert.equal(P.varietyBudget(base, days), Math.floor(0.3 * n + 1e-9));
  assert.equal(P.varietyBudget(base, [DAYS.cheat]), 0, 'un jour de cheat meal ne compte pas');
  assert.equal(P.varietyBudget(base, []), 0);
  // pas d'erreur d'arrondi : (1 − 0,8) × 10 créneaux = 2 répétitions
  const c8 = plannerCtx(withVariety(w, { minDistinctShare: 0.8 }));
  const three = [DAYS.repos, DAYS.repos, DAYS.repos];
  assert.equal(P.varietyBudget(c8, three), Math.floor(0.2 * slots(c8, three) + 1e-9));
  assert.equal(P.varietyBudget(plannerCtx(withVariety(w, { minDistinctShare: 1 })), days), 0);
  // un jour long (a ≥ longFrom) a le même nombre de créneaux obligatoires à 1 125 et à 1 500 kcal actives : le budget ne dépend que des calories actives
  assert.equal(slots(base, [DAYS.longue]), slots(base, [DAYS.moyenne]));
});

test('variété : plafond par repas, jamais deux fois le même jour, plancher de repas distincts, pour tous les profils fictifs', async () => {
  const w = await ordinaryWorld();
  let withRepeat = 0;
  let weeks = 0;
  for (const [name, profile] of Object.entries(PROFILES)) {
    const ctx = plannerCtx(w, profile);
    for (const seed of SEEDS) {
      const plan = P.generateWeek(ctx, { seed });
      assertVariety(plan, w.config, `${name}, graine ${seed}`);
      const regular = plan.days.filter((d) => !d.cheat).flatMap((d) => d.meals.map(([, id]) => id));
      assert.ok(regular.length - new Set(regular).size <= P.varietyBudget(ctx, plan.days), `${name}, graine ${seed} : budget de répétitions dépassé`);
      if (regular.length > new Set(regular).size) withRepeat += 1;
      weeks += 1;
    }
  }
  assert.ok(withRepeat > weeks / 2, `un repas revient dans la plupart des semaines (${withRepeat} sur ${weeks})`);
});

test('variété : maxPerMeal = 1 ou part distincte = 100 % redonnent l\'ancien comportement (aucun repas répété)', async () => {
  const w = await ordinaryWorld();
  for (const patch of [{ maxPerMeal: 1 }, { minDistinctShare: 1 }]) {
    const ctx = plannerCtx(withVariety(w, patch));
    for (const seed of SEEDS.slice(0, 25)) {
      const plan = P.generateWeek(ctx, { seed });
      assert.equal(new Set(ids(plan)).size, ids(plan).length, `${JSON.stringify(patch)}, graine ${seed}`);
      assert.deepEqual(codes(P.viewPlan(ctx, plan)).filter((c) => !['bonus', 'bonus-take', 'macro-week'].includes(c)), []);
    }
  }
});

test('variété : une part distincte plus basse ou un plafond plus haut autorise davantage de répétitions, jamais au-delà du réglage', async () => {
  const w = await ordinaryWorld();
  const repeated = (patch) => {
    const ctx = plannerCtx(withVariety(w, patch));
    return SEEDS.slice(0, 25).map((seed) => {
      const plan = P.generateWeek(ctx, { seed });
      assertVariety(plan, ctx.config, `${JSON.stringify(patch)}, graine ${seed}`);
      return ids(plan).length - new Set(ids(plan)).size;
    }).reduce((a, b) => a + b, 0);
  };
  assert.ok(repeated({ minDistinctShare: 0.5 }) > repeated({ minDistinctShare: 0.9 }));
  assert.ok(repeated({ maxPerMeal: 3, minDistinctShare: 0.5, reuseWeight: 8 }) > 0);
});

test('variété : préférer les repas dont les aliments sont déjà dans la semaine réduit la liste de courses', async () => {
  const w = await world();
  const mean = (patch) => {
    const ctx = plannerCtx(withVariety(w, patch));
    const xs = SEEDS.slice(0, 30).map((seed) => shoppingLines(P.viewPlan(ctx, P.generateWeek(ctx, { seed }))));
    return xs.reduce((a, b) => a + b, 0) / xs.length;
  };
  const neutral = mean({ maxPerMeal: 1, reuseWeight: 1, ingredientAffinity: 0 });
  const tuned = mean({});
  assert.ok(tuned < neutral * 0.9, `${tuned.toFixed(1)} aliments à acheter contre ${neutral.toFixed(1)} sans préférence`);
});

test('variété : regénérer un jour ou changer ses calories actives ou son cheat meal garde le plafond et le plancher, sans toucher aux autres jours', async () => {
  const w = await ordinaryWorld();
  const ctx = plannerCtx(w);
  for (const seed of SEEDS.slice(0, 12)) {
    const plan = P.generateWeek(ctx, { seed });
    for (let i = 0; i < plan.days.length; i += 1) {
      const others = (p) => p.days.filter((_, j) => j !== i);
      const again = P.regenerateDay(ctx, plan, i, { seed: seed + 5 });
      assert.deepEqual(others(again), others(plan));
      assertVariety(again, w.config, `graine ${seed}, jour ${i} regénéré`);
      const typed = P.setDayActive(ctx, plan, i, plan.days[i].active === 1500 ? 375 : 1500, { seed: seed + 6 });
      assert.deepEqual(others(typed), others(plan));
      assertVariety(typed, w.config, `graine ${seed}, jour ${i} : calories actives changées`);
      const cheat = P.setDayCheat(ctx, plan, i, !plan.days[i].cheat, { seed: seed + 7 });
      assert.deepEqual(others(cheat), others(plan));
      assertVariety(cheat, w.config, `graine ${seed}, jour ${i} : cheat meal inversé`);
    }
  }
});

test('auditPlan : « variety » sous la part distincte minimale, « repeat-cap » au-delà du plafond, plus de « repeat »', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const plan = P.generateWeek(plannerCtx(withVariety(w, { maxPerMeal: 1 })), { seed: 1 }); // semaine sans aucune répétition
  const base = P.viewPlan(ctx, plan);
  assert.ok(!codes(base).some((c) => ['variety', 'repeat-cap', 'repeat'].includes(c)));
  // le même déjeuner partout : au-delà du plafond et sous la part distincte
  const lunch = plan.days[0].meals.find(([slot]) => slot === 'Déjeuner')[1];
  const flat = JSON.parse(JSON.stringify(plan));
  for (const d of flat.days) for (const m of d.meals) if (m[0] === 'Déjeuner' && !d.cheat) m[1] = lunch;
  const view = P.viewPlan(ctx, flat);
  const cap = view.warnings.find((x) => x.code === 'repeat-cap');
  assert.ok(cap && cap.level === 'info' && cap.day === null && cap.text.includes('fois dans la semaine'));
  assert.ok(!codes(view).includes('repeat'));
  // 6 déjeuners identiques sur 32 créneaux : 5 répétitions, sous le budget (9) : pas d'avertissement de variété
  assert.ok(!codes(view).includes('variety'));
  // tous les créneaux de même catégorie identiques : le budget de répétitions est dépassé
  const many = JSON.parse(JSON.stringify(plan));
  const bySlot = new Map();
  for (const d of many.days) if (!d.cheat) for (const m of d.meals) { if (!bySlot.has(m[0])) bySlot.set(m[0], m[1]); m[1] = bySlot.get(m[0]); }
  const warn = P.viewPlan(ctx, many).warnings.find((x) => x.code === 'variety');
  assert.ok(warn && warn.level === 'warn' && warn.day === null && /% de repas distincts/.test(warn.text));
  // retirer des repas (non répétés) ne déclenche pas d'avertissement de variété
  let removed = plan;
  for (let k = 0; k < 4; k += 1) removed = P.removeMealAt(removed, k, 0);
  assert.ok(!codes(P.viewPlan(ctx, removed)).includes('variety'));
});
