import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/planner.js';
import { validateData } from '../scripts/validate-data.mjs';
import { FICTIVE, FICTIVE_F, plannerCtx, world } from './helpers.mjs';

// Créneaux optionnels (collation, et récupération et « pendant l'effort » les jours de sortie courte), tirés après les créneaux obligatoires.
// Les tests ne dépendent d'aucune graine précise : ils bouclent sur plusieurs graines et plusieurs profils FICTIFS.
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

test('règles dures et variété : aucun avertissement, au moins 70 % de repas distincts, plafond par repas (tous profils)', async () => {
  const w = await world();
  const forbidden = ['legume', 'salmon', 'offal', 'milk-cocoa', 'context', 'category', 'variety', 'empty-slot', 'missing-meal', 'incomplete'];
  const { maxPerMeal, minDistinctShare } = w.config.planner.variety;
  let omitted = 0;
  for (const [name, profile] of Object.entries(PROFILES)) {
    const ctx = plannerCtx(w, profile);
    for (const seed of SEEDS) {
      const plan = P.generateWeek(ctx, { seed });
      const view = P.viewPlan(ctx, plan);
      assert.deepEqual(view.warnings.filter((x) => forbidden.includes(x.code)).map((x) => x.code), [], `${name}, graine ${seed}`);
      const regular = plan.days.filter((d) => !P.isFixedType(w.config, d.dayType)).flatMap((d) => d.meals.map(([, id]) => id));
      assert.ok(new Set(regular).size / regular.length >= minDistinctShare - 1e-9, `${name}, graine ${seed} : ${new Set(regular).size} repas distincts sur ${regular.length}`);
      assert.ok(regular.length - new Set(regular).size <= P.varietyBudget(w.config, plan.days.map((d) => d.dayType)), `${name}, graine ${seed} : budget de répétitions dépassé`);
      const counts = new Map();
      for (const id of regular) counts.set(id, (counts.get(id) ?? 0) + 1);
      assert.ok([...counts.values()].every((n) => n <= maxPerMeal), `${name}, graine ${seed} : plafond par repas`);
      omitted += plan.days.reduce((n, d) => n + P.slotsFor(w.config, P.dayTypeOf(w.config, d.dayType)).length - d.meals.length, 0);
    }
  }
  assert.ok(omitted > 0, 'au moins un créneau optionnel est omis sur l\'échantillon');
});

test('empty-slot : un créneau obligatoire vide est signalé, un créneau optionnel absent ne l\'est pas', async () => {
  const w = await world();
  const ctx = plannerCtx(w, FICTIVE);
  const plan = uniform(ctx, 1, 'courte');
  const day = plan.days.find((d) => slotsOfDay(d).includes(COLLATION)) ?? plan.days[0];
  const index = plan.days.indexOf(day);
  const without = (slot) => ({ ...plan, days: plan.days.map((d, i) => (i === index ? { ...d, meals: d.meals.filter(([s]) => s !== slot) } : d)) });
  const emptyOf = (p) => P.viewPlan(ctx, p).warnings.filter((x) => x.code === 'empty-slot' && x.day === day.label);
  assert.equal(emptyOf(without(COLLATION)).length, 0, 'collation absente : rien à signaler');
  assert.equal(emptyOf(without(RECUP)).length, 0, 'récupération absente un jour de sortie courte : rien à signaler');
  const dej = emptyOf(without('Déjeuner'));
  assert.equal(dej.length, 1);
  assert.match(dej[0].text, /Déjeuner/);
  // la récupération reste obligatoire un jour de sortie longue
  const longue = uniform(ctx, 1, 'longue');
  const stripped = { ...longue, days: longue.days.map((d, i) => (i === 0 ? { ...d, meals: d.meals.filter(([s]) => s !== RECUP) } : d)) };
  assert.equal(P.viewPlan(ctx, stripped).warnings.filter((x) => x.code === 'empty-slot' && x.day === longue.days[0].label).length, 1);
});

test('un planning ancien (tous les créneaux présents) se relit et se recalcule sans changement', async () => {
  const w = await world();
  for (const profile of [FICTIVE, FICTIVE_F, null]) {
    const ctx = plannerCtx(w, profile);
    const old = withPlanner(ctx, { optional: undefined, optionalLast: undefined }); // génération d'avant : créneaux fixes
    for (const seed of SEEDS.slice(0, 10)) {
      const plan = JSON.parse(JSON.stringify(P.generateWeek(old, { seed })));
      for (const d of plan.days) assert.deepEqual(sorted(slotsOfDay(d)), sorted(P.slotsFor(w.config, P.dayTypeOf(w.config, d.dayType))));
      assert.deepEqual(P.sanitizePlan(plan, { dayTypeIds: w.config.dayTypes.map((t) => t.id), adjust: w.config.planner.adjust }), plan, 'relecture identique');
      const a = P.viewPlan(ctx, plan);
      const b = P.viewPlan(old, plan);
      assert.deepEqual(a.warnings, b.warnings, `graine ${seed} : mêmes avertissements`);
      assert.deepEqual(a.days.map((d) => [d.factor, d.adjusted.kcal, d.delta]), b.days.map((d) => [d.factor, d.adjusted.kcal, d.delta]));
      assert.deepEqual(a.shopping, b.shopping);
    }
  }
});

test('regenerateDay, setDayType, remplacement et retrait : un jour sans collation, récupération ou effort reste cohérent', async () => {
  const w = await world();
  const ctx = plannerCtx(w, FICTIVE_F);
  let plan = P.generateWeek(ctx, { seed: 5, dayTypes: Array(7).fill('courte') });
  let omittedDay = -1;
  for (let s = 1; s < 40 && omittedDay < 0; s += 1) {
    plan = P.generateWeek(ctx, { seed: s, dayTypes: Array(7).fill('courte') });
    omittedDay = plan.days.findIndex((d) => d.meals.length < 6);
  }
  assert.ok(omittedDay >= 0, 'un jour avec un créneau omis existe');
  // retrait puis rétablissement : le créneau reprend sa place, aucun avertissement de créneau vide
  const day = plan.days[omittedDay];
  const removed = P.removeMealAt(plan, omittedDay, 0);
  assert.equal(P.viewPlan(ctx, removed).warnings.filter((x) => x.code === 'empty-slot').length, 0);
  const back = P.restoreMealAt(ctx, removed, omittedDay, 0);
  assert.deepEqual(back.days[omittedDay].meals, day.meals);
  // remplacement d'un repas du jour et suggestions
  assert.ok(P.swapCandidates(ctx, plan, omittedDay, 0).length > 0);
  const swapped = P.replacePlanMealAt(plan, omittedDay, 0, P.swapCandidates(ctx, plan, omittedDay, 0)[0].id);
  assert.equal(P.viewPlan(ctx, swapped).days[omittedDay].items.length, day.meals.length);
  // régénération : les autres jours ne bougent pas, la règle des optionnels est reprise
  const regen = P.regenerateDay(ctx, plan, omittedDay);
  plan.days.forEach((d, i) => { if (i !== omittedDay) assert.deepEqual(regen.days[i].meals, d.meals); });
  for (const s of ['Petit-déjeuner', 'Déjeuner', 'Dîner']) assert.ok(slotsOfDay(regen.days[omittedDay]).includes(s));
  // changement de type vers une sortie longue : récupération et effort redeviennent obligatoires
  const longue = P.setDayType(ctx, plan, omittedDay, 'longue');
  for (const s of [RECUP, EFFORT]) assert.ok(slotsOfDay(longue.days[omittedDay]).includes(s), `« ${s} » obligatoire en sortie longue`);
  const view = P.viewPlan(ctx, longue);
  assert.ok(view.shopping.groups.length > 0);
});

test('validation : blocs planner.optional et planner.optionalLast (obligatoires, sorties, priorité, marge)', async () => {
  const { loadData } = await import('../scripts/validate-data.mjs');
  const d0 = await loadData();
  const run = (mut) => { const d = structuredClone(d0); mut(d.config.planner); return validateData(d).errors.filter((e) => /planner\.optional/.test(e)); };
  assert.deepEqual(run(() => {}), []);
  assert.ok(run((p) => { delete p.optional; }).some((e) => /optional : bloc .* manquant/.test(e)));
  assert.ok(run((p) => { delete p.optionalLast; }).some((e) => /optionalLast : bloc .* manquant/.test(e)));
  assert.ok(run((p) => { p.optional['Créneau inconnu'] = 'all'; }).some((e) => /absent de config\.planner\.slots/.test(e)));
  assert.ok(run((p) => { p.optional['Collation'] = []; }).some((e) => /« all » ou liste non vide/.test(e)));
  assert.ok(run((p) => { p.optional['Récupération'] = ['interminable']; }).some((e) => /sortie « interminable » inconnue/.test(e)));
  assert.ok(run((p) => { p.optionalLast.tol = -0.1; }).some((e) => /tol : nombre entre 0 et 1/.test(e)));
  assert.ok(run((p) => { p.optionalLast.priority = [COLLATION]; }).some((e) => /priority/.test(e)), 'priorité incomplète');
  assert.ok(run((p) => { p.optionalLast.priority = [EFFORT, EFFORT, COLLATION]; }).some((e) => /priority/.test(e)), 'priorité avec doublon');
});
