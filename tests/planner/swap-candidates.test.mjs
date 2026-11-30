import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { plannerCtx, world } from '../helpers.mjs';

const SEED = 5; // lundi sortie courte, mardi veille de repas plaisir, mercredi cheat meal, jeudi lendemain de repas plaisir…
const idsOf = (list) => list.map((m) => m.id);
const slotIndex = (plan, di, slot) => plan.days[di].meals.findIndex(([s]) => s === slot);

// Semaine contenant un repas d'abats un jour ouvert autre que le mardi (jour 1). Le tirage dépend des données : on cherche la première graine
// (à partir de SEED) qui convient, au lieu de supposer que SEED en produit une. Renvoie { plan, day, index, id } du repas d'abats.
function weekWithOffal(w, ctx) {
  for (let seed = SEED; seed < SEED + 300; seed++) {
    const plan = P.generateWeek(ctx, { seed });
    for (let day = 0; day < plan.days.length; day++) {
      if (day === 1 || P.isFixedType(w.config, plan.days[day].dayType)) continue;
      const index = plan.days[day].meals.findIndex(([, id]) => P.isOffal(ctx.mealIdx.get(id), w.config));
      if (index >= 0) return { plan, day, index, id: plan.days[day].meals[index][1] };
    }
  }
  throw new Error('aucune semaine avec un repas d\'abats sur 300 graines');
}

test('replacePlanMealAt : garde le créneau, ne touche ni aux autres jours, ni aux repas retirés, ni aux ajustements, ni à l\'original', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  let plan = P.generateWeek(ctx, { seed: SEED });
  plan = P.removeMealAt(plan, 1, 2);
  plan = { ...plan, adjust: 1.1, days: plan.days.map((d, i) => (i === 1 ? { ...d, adjust: 1.2 } : d)) };
  const snap = JSON.stringify(plan);
  const [slot] = plan.days[1].meals[0];
  const next = P.replacePlanMealAt(plan, 1, 0, 'autre-repas');
  assert.equal(JSON.stringify(plan), snap, 'le planning d\'origine ne bouge pas');
  assert.deepEqual(next.days[1].meals[0], [slot, 'autre-repas']);
  assert.deepEqual(next.days[1].meals.slice(1), plan.days[1].meals.slice(1));
  assert.deepEqual(next.days[1].removed, plan.days[1].removed);
  assert.equal(next.days[1].adjust, 1.2);
  assert.equal(next.adjust, 1.1);
  next.days.forEach((d, i) => { if (i !== 1) assert.deepEqual(d, plan.days[i], `jour ${i} inchangé`); });
  assert.deepEqual({ ...next, days: [] }, { ...plan, days: [] });
});

test('replacePlanMealAt : par rang (deux fois le même repas dans un jour), sans effet si rang invalide ou même repas', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const plan = P.generateWeek(ctx, { seed: SEED });
  const twice = { ...plan, days: plan.days.map((d, i) => (i === 0 ? { ...d, meals: [['Déjeuner', 'x'], ['Dîner', 'x']] } : d)) };
  assert.deepEqual(P.replacePlanMealAt(twice, 0, 1, 'y').days[0].meals, [['Déjeuner', 'x'], ['Dîner', 'y']]);
  assert.deepEqual(P.replacePlanMealAt(twice, 0, 0, 'y').days[0].meals, [['Déjeuner', 'y'], ['Dîner', 'x']]);
  assert.equal(P.replacePlanMealAt(plan, 0, 99, 'y'), plan);
  assert.equal(P.replacePlanMealAt(plan, 99, 0, 'y'), plan);
  assert.equal(P.replacePlanMealAt(plan, 0, 0, plan.days[0].meals[0][1]), plan);
});

test('swapCandidates : lait + cacao seulement dès milkCocoa.fromActive kcal actives (seuil lu dans la config)', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const milkCocoa = w.meals.filter((m) => P.hasMilkCocoa(m, w.config));
  assert.ok(milkCocoa.some((m) => m.category === 'Récupération'));
  const plan = P.generateWeek(ctx, { seed: SEED, dayTypes: Array(7).fill('moyenne') }); // 1 125 kcal actives : récupération, lait + cacao permis
  const at = slotIndex(plan, 0, 'Récupération');
  assert.ok(at >= 0);
  assert.ok(idsOf(P.swapCandidates(ctx, plan, 0, at)).some((id) => milkCocoa.some((m) => m.id === id)), 'sous le seuil par défaut (750), lait + cacao est proposé');
  // seuil relevé au-dessus des 1 125 kcal actives du jour : aucun lait + cacao, sur aucun créneau, et la pastille le dit
  const strict = { ...ctx, config: { ...w.config, planner: { ...w.config.planner, rules: { ...w.config.planner.rules, milkCocoa: { ...w.config.planner.rules.milkCocoa, fromActive: 1400 } } } } };
  for (let mi = 0; mi < plan.days[0].meals.length; mi += 1) assert.ok(P.swapCandidates(strict, plan, 0, mi).every((m) => !P.hasMilkCocoa(m, w.config)), `créneau ${mi} : lait + cacao proposé`);
  const issues = P.swapIssues(strict, plan, 0, at, milkCocoa.find((m) => m.category === 'Récupération'));
  assert.ok(issues.some((x) => x.code === 'milk-cocoa' && x.level === 'warn' && /kcal actives/.test(x.label)));
  // la sortie longue (1 500) passe le seuil relevé
  const longue = P.generateWeek(strict, { seed: SEED, dayTypes: Array(7).fill('longue') });
  assert.ok(P.milkCocoaAllowed(strict, P.dayTypeOf(w.config, 'longue')));
  assert.ok(P.swapCandidates(strict, longue, 0, slotIndex(longue, 0, 'Récupération')).some((m) => P.hasMilkCocoa(m, w.config)));
});

test('swapCandidates : jamais un second repas d\'abats ; le repas remplacé n\'est pas compté dans le quota', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const offal = (m) => P.isOffal(m, w.config);
  const { plan, day: offalDay, index: at } = weekWithOffal(w, ctx);
  // un autre dîner de la semaine : le quota est atteint, aucun repas d'abats
  const din = slotIndex(plan, 1, 'Dîner');
  assert.ok(w.meals.some((m) => offal(m) && m.category === 'Dîner'), 'sans le quota, des repas d\'abats conviendraient au créneau');
  assert.deepEqual(P.swapCandidates(ctx, plan, 1, din).filter(offal), []);
  // le repas d'abats lui-même : on peut le remplacer par un autre repas d'abats (le sien ne compte pas)
  assert.ok(P.swapCandidates(ctx, plan, offalDay, at).some(offal));
  // jamais deux repas d'abats dans la semaine après un remplacement proposé
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const p = P.generateWeek(ctx, { seed });
    p.days.forEach((d, di) => d.meals.forEach((_, mi) => {
      for (const m of P.swapCandidates(ctx, p, di, mi)) {
        const after = P.replacePlanMealAt(p, di, mi, m.id);
        const n = after.days.flatMap((x) => x.meals).filter(([, id]) => offal(ctx.mealIdx.get(id))).length;
        assert.ok(n <= w.config.planner.rules.maxOffalPerWeek, `${d.label} : ${n} repas d'abats avec ${m.name}`);
      }
    }));
  }
});

test('swapCandidates : sur le jour fixe, seuls les blocs cheat meal ; aucun bloc cheat meal sur un jour ouvert', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const plan = P.generateWeek(ctx, { seed: SEED });
  const cheatDay = plan.days.findIndex((d) => P.isFixedType(w.config, d.dayType));
  const cands = P.swapCandidates(ctx, plan, cheatDay, 0);
  const current = plan.days[cheatDay].meals[0][1];
  assert.deepEqual(idsOf(cands), w.meals.filter((m) => m.cheat && m.id !== current).map((m) => m.id));
  assert.ok(cands.every((m) => m.category === 'Repas plaisir' && m.cheat));
  // jour ouvert : aucun bloc cheat meal
  plan.days.forEach((d, di) => {
    if (di !== cheatDay) d.meals.forEach((_, mi) => assert.ok(P.swapCandidates(ctx, plan, di, mi).every((m) => !m.cheat)));
  });
});

test('swapCandidates : exclut seulement le repas actuel ; un repas déjà dans la semaine reste proposé (ingrédients déjà achetés) ; indices invalides : liste vide', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  let inWeek = 0;
  for (const seed of [SEED, 11, 12]) {
    const plan = P.generateWeek(ctx, { seed });
    const all = new Set(plan.days.flatMap((d) => d.meals.map(([, id]) => id)));
    plan.days.forEach((d, di) => d.meals.forEach(([, current], mi) => {
      const cands = P.swapCandidates(ctx, plan, di, mi);
      assert.ok(cands.every((m) => m.id !== current), `${d.label} : le repas actuel est proposé`);
      // un repas déjà dans la semaine (un autre jour, ou un autre créneau du jour) est proposé dès qu'il tient les règles : information seulement
      for (const id of all) {
        const m = ctx.mealIdx.get(id);
        if (id === current || m.incomplete) continue;
        const warned = P.swapIssues(ctx, plan, di, mi, m).some((i) => i.level === 'warn');
        assert.equal(cands.some((c) => c.id === id), !warned, `${d.label} : ${m.name}`);
      }
      inWeek += cands.filter((m) => all.has(m.id)).length;
    }));
  }
  assert.ok(inWeek > 0, 'au moins un repas déjà dans la semaine est proposé');
  const plan = P.generateWeek(ctx, { seed: SEED });
  assert.deepEqual(P.swapCandidates(ctx, plan, 0, 99), []);
  assert.deepEqual(P.swapCandidates(ctx, plan, 99, 0), []);
  // un repas retiré n'est pas compté comme « déjà dans la semaine » (le rétablir ensuite le ferait signaler comme répété)
  const removed = P.removeMealAt(plan, 0, 1);
  assert.ok(P.swapCandidates(ctx, removed, 0, 0).length > 0);
});

test('swapCandidates : ne modifie ni le planning ni le contexte', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const plan = P.generateWeek(ctx, { seed: SEED });
  const snap = JSON.stringify([plan, ctx.targets, ctx.week]);
  P.swapCandidates(ctx, plan, 0, 1);
  P.swapIssues(ctx, plan, 0, 1, w.meals[0]);
  assert.equal(JSON.stringify([plan, ctx.targets, ctx.week]), snap);
});
