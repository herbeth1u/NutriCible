import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../src/calc.js';
import * as P from '../../src/planner.js';
import { clampFactor, FACTOR_MAX, FACTOR_MIN } from '../../src/day.js';
import { DAYS, FICTIVE, plannerCtx, uniformDays, world } from '../helpers.mjs';

const SEED = 5; // graine fixe du tirage ; la semaine type est celle de data/days.json
const codes = (issues) => issues.map((i) => i.code);
const idsOf = (list) => list.map((m) => m.id);
const slotIndex = (plan, di, slot) => plan.days[di].meals.findIndex(([s]) => s === slot);

// Semaine contenant un repas d'abats un jour ouvert autre que le mardi (jour 1). Le tirage dépend des données : on cherche la première graine
// (à partir de SEED) qui convient, au lieu de supposer que SEED en produit une. Renvoie { plan, day, index, id } du repas d'abats.
function weekWithOffal(w, ctx) {
  for (let seed = SEED; seed < SEED + 300; seed++) {
    const plan = P.generateWeek(ctx, { seed });
    for (let day = 0; day < plan.days.length; day++) {
      if (day === 1 || plan.days[day].cheat) continue;
      const index = plan.days[day].meals.findIndex(([, id]) => P.isOffal(ctx.mealIdx.get(id), w.config));
      if (index >= 0) return { plan, day, index, id: plan.days[day].meals[index][1] };
    }
  }
  throw new Error('aucune semaine avec un repas d\'abats sur 300 graines');
}

test('swapIssues : les bonnes pastilles (déjà dans la semaine, autre catégorie, lait + cacao, abats)', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const { plan, id: rognons } = weekWithOffal(w, ctx);
  const mardiDinner = slotIndex(plan, 1, 'Dîner');
  const meal = (id) => ctx.mealIdx.get(id);
  // le repas d'abats de la semaine (un autre jour que le mardi) proposé le mardi : déjà dans la semaine et second repas d'abats
  assert.deepEqual(P.swapIssues(ctx, plan, 1, mardiDinner, meal(rognons)), [
    { code: 'used', label: 'déjà dans la semaine', level: 'info' }, // information : pas une règle
    { code: 'offal', label: '2e repas d\'abats', level: 'warn' },
  ]);
  // un déjeuner à la place d'un dîner : autre catégorie
  const dej = w.meals.find((m) => m.category === 'Déjeuner' && !plan.days.some((d) => d.meals.some(([, id]) => id === m.id)) );
  assert.deepEqual(P.swapIssues(ctx, plan, 1, mardiDinner, dej), [{ code: 'category', label: 'autre catégorie', level: 'warn' }]);
  // un repas plaisir qui n'est pas un bloc cheat meal (pizza) un jour de cheat meal : seuls les blocs cheat meal sont tirés ce jour-là
  const cheatDay = plan.days.findIndex((d) => d.cheat);
  assert.deepEqual(codes(P.swapIssues(ctx, plan, cheatDay, 0, meal('pla-pizza-margherita'))), ['category']);
  assert.deepEqual(codes(P.swapIssues(ctx, plan, cheatDay, 0, meal('pla-cheat-buffet'))), []);
  // lait + cacao sous milkCocoa.fromActive (seuil relevé à 1 400 pour un jour à 1 125 kcal actives), à la place de la récupération
  const strict = { ...ctx, config: { ...w.config, planner: { ...w.config.planner, rules: { ...w.config.planner.rules, milkCocoa: { ...w.config.planner.rules.milkCocoa, fromActive: 1400 } } } } };
  const moyenne = P.generateWeek(strict, { seed: SEED, days: uniformDays(DAYS.moyenne) });
  const rec = slotIndex(moyenne, 0, 'Récupération');
  for (const m of w.meals.filter((x) => P.hasMilkCocoa(x, w.config) && x.category === 'Récupération')) {
    const c = codes(P.swapIssues(strict, moyenne, 0, rec, m));
    assert.ok(c.includes('milk-cocoa'), m.name);
    assert.ok(!c.includes('category'), `${m.name} est bien une récupération`);
  }
  assert.deepEqual(codes(P.swapIssues(ctx, moyenne, 0, rec, w.meals.find((m) => P.hasMilkCocoa(m, w.config)))), [], 'au seuil par défaut (750) : permis');
  assert.deepEqual(P.swapIssues(strict, moyenne, 0, rec, null), []);
  assert.deepEqual(P.swapIssues(ctx, plan, 0, 99, meal(rognons)), []);
});

test('swapIssues : le libellé du quota d\'abats suit config.planner.rules.maxOffalPerWeek', async () => {
  const w = await world();
  const offal = w.meals.filter((m) => P.isOffal(m, w.config));
  assert.ok(offal.length >= 3);
  const config = { ...w.config, planner: { ...w.config.planner, rules: { ...w.config.planner.rules, maxOffalPerWeek: 2 } } };
  const ctx = { ...plannerCtx(w), config };
  // Semaine sans aucun repas d'abats ni repas offal[2] (le tirage dépend des données) : le quota se compte à partir des repas posés ci-dessous.
  const clean = (p) => !p.days.some((d) => d.meals.some(([, id]) => offal.some((m) => m.id === id)));
  let plan = null;
  for (let seed = SEED; !plan && seed < SEED + 300; seed++) { const p = P.generateWeek(plannerCtx(w), { seed }); if (clean(p)) plan = p; }
  assert.ok(plan, 'aucune semaine sans abats sur 300 graines');
  const put = (p, di, mi, id) => P.replacePlanMealAt(p, di, mi, id);
  let p = put(plan, 0, slotIndex(plan, 0, 'Dîner'), offal[0].id);
  p = put(p, 1, slotIndex(p, 1, 'Dîner'), offal[1].id);
  const at = slotIndex(p, 3, 'Dîner');
  assert.deepEqual(P.swapIssues(ctx, p, 3, at, offal[2]).map((i) => i.label), ['3e repas d\'abats']);
  // un seul repas d'abats dans la semaine : le quota de 2 n'est pas atteint
  const one = put(plan, 0, slotIndex(plan, 0, 'Dîner'), offal[0].id);
  assert.deepEqual(codes(P.swapIssues(ctx, one, 3, slotIndex(one, 3, 'Dîner'), offal[2])), []);
});

test('swapCandidates et swapIssues disent la même chose : proposé ⇔ complet, pas le repas actuel, aucun avertissement (l\'information « déjà dans la semaine » n\'exclut pas)', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  for (const seed of [SEED, 11, 12]) {
    const plan = P.generateWeek(ctx, { seed });
    plan.days.forEach((d, di) => d.meals.forEach(([, current], mi) => {
      const expected = w.meals.filter((m) => !m.incomplete && m.id !== current && P.swapIssues(ctx, plan, di, mi, m).every((i) => i.level === 'info')).map((m) => m.id);
      assert.deepEqual(idsOf(P.swapCandidates(ctx, plan, di, mi)), expected, `${d.label}, graine ${seed}`);
    }));
  }
});

test('après un remplacement, viewPlan reste cohérent : budget, facteur borné, apports, liste de courses, retraits et ajustements', async () => {
  const w = await world();
  const ctx = plannerCtx(w, FICTIVE);
  let plan = P.generateWeek(ctx, { seed: SEED });
  plan = P.removeMealAt(plan, 3, 4); // un repas retiré dans un autre jour
  plan = { ...plan, adjust: 1.1, days: plan.days.map((d, i) => (i === 0 ? { ...d, adjust: 1.2 } : d)) };
  const before = P.viewPlan(ctx, plan);
  const at = slotIndex(plan, 0, 'Déjeuner');
  const [to] = P.swapCandidates(ctx, plan, 0, at);
  const next = P.replacePlanMealAt(plan, 0, at, to.id);
  const after = P.viewPlan(ctx, next);
  const d = after.days[0];
  // le créneau et le repas
  assert.equal(d.items[at].slot, 'Déjeuner');
  assert.equal(d.items[at].id, to.id);
  assert.deepEqual(next.days.map((x) => x.removed), plan.days.map((x) => x.removed));
  assert.equal(after.week.adjust, 1.1);
  assert.equal(d.adjust, 1.2);
  // budgets : seuls les kcal du jour fixe les modifient, et le jour fixe n'a pas changé
  assert.deepEqual(after.days.map((x) => x.budget), before.days.map((x) => x.budget));
  // apports du jour = somme des repas × facteur ; facteur recalculé, arrondi au centième et borné
  assert.deepEqual(d.totals, C.sum(d.items.map((it) => it.meal.totals)));
  assert.equal(d.base, C.fitFactor(d.basis.kcal, d.budget, w.config.planner.step));
  assert.equal(d.factor, clampFactor(d.base * d.mult));
  assert.ok(d.factor >= FACTOR_MIN && d.factor <= FACTOR_MAX);
  assert.deepEqual(d.adjusted, C.scale(d.totals, d.factor));
  assert.equal(d.delta, d.adjusted.kcal - d.budget);
  // les autres jours : mêmes repas, mêmes facteurs
  after.days.forEach((x, i) => { if (i !== 0) { assert.deepEqual(x.items.map((it) => it.id), before.days[i].items.map((it) => it.id)); assert.equal(x.factor, before.days[i].factor); } });
  // liste de courses : les aliments du nouveau repas y sont, ceux de l'ancien repas qui ne servent plus ailleurs n'y sont plus
  const inList = (view) => new Set(view.shopping.groups.flatMap((g) => g.items.map((e) => e.id)));
  const foodsOf = (m) => m.lines.filter((l) => !l.missing && l.food).map((l) => l.id);
  const old = ctx.mealIdx.get(plan.days[0].meals[at][1]);
  const others = new Set(after.days.flatMap((x) => x.items.filter((it) => it.id !== to.id).flatMap((it) => (it.meal ? foodsOf(it.meal) : []))));
  for (const id of foodsOf(to)) assert.ok(inList(after).has(id), `${id} manque dans la liste de courses`);
  for (const id of foodsOf(old)) if (!others.has(id) && !foodsOf(to).includes(id)) assert.ok(!inList(after).has(id), `${id} reste dans la liste de courses`);
});

test('après un remplacement, un repas signalé donne l\'avertissement habituel de auditPlan', async () => {
  const w = await world();
  const ctx = plannerCtx(w, FICTIVE);
  const plan = P.generateWeek(ctx, { seed: SEED });
  const strict = { ...ctx, config: { ...w.config, planner: { ...w.config.planner, rules: { ...w.config.planner.rules, milkCocoa: { ...w.config.planner.rules.milkCocoa, fromActive: 1400 } } } } };
  const moyenne = P.generateWeek(strict, { seed: SEED, days: uniformDays(DAYS.moyenne) });
  const rec = slotIndex(moyenne, 0, 'Récupération');
  const milkCocoa = w.meals.find((m) => P.hasMilkCocoa(m, w.config) && m.category === 'Récupération');
  const view = P.viewPlan(strict, P.replacePlanMealAt(moyenne, 0, rec, milkCocoa.id));
  assert.ok(view.warnings.some((x) => x.code === 'milk-cocoa' && x.day === moyenne.days[0].label));
  // un repas déjà présent ailleurs (2 fois, sous le plafond) : une répétition normale, aucune information ni avertissement
  const count = (id) => plan.days.flatMap((d) => d.meals).filter(([, x]) => x === id).length;
  const lunchOf = (di) => plan.days[di].meals[slotIndex(plan, di, 'Déjeuner')]?.[1];
  const from = [1, 2, 3, 4, 5, 6].find((di) => lunchOf(di) && count(lunchOf(di)) === 1); // un déjeuner présent une seule fois : le copier le fait apparaître 2 fois
  const dejMardi = lunchOf(from);
  const rep = P.viewPlan(ctx, P.replacePlanMealAt(plan, 0, slotIndex(plan, 0, 'Déjeuner'), dejMardi));
  assert.ok(!rep.warnings.some((x) => x.code === 'repeat'), 'l\'information « repeat » n\'existe plus');
  assert.ok(!rep.warnings.some((x) => x.code === 'repeat-cap'));
  assert.ok(rep.warnings.filter((x) => x.level === 'warn').every((x) => P.viewPlan(ctx, plan).warnings.some((b) => b.code === x.code && b.day === x.day)), 'aucun avertissement nouveau');
  // une 3e occurrence dépasse le plafond : information « repeat-cap » (niveau `info`)
  const other = [1, 2, 3, 4, 5, 6].find((di) => di !== from && slotIndex(plan, di, 'Déjeuner') >= 0);
  const third = P.replacePlanMealAt(P.replacePlanMealAt(plan, 0, slotIndex(plan, 0, 'Déjeuner'), dejMardi), other, slotIndex(plan, other, 'Déjeuner'), dejMardi);
  const cap = P.viewPlan(ctx, third).warnings.filter((x) => x.code === 'repeat-cap');
  assert.equal(cap.length, 1);
  assert.equal(cap[0].level, 'info');
  assert.equal(cap[0].day, null);
  // un autre créneau : l'avertissement habituel « catégorie » apparaît dans le planning, au jour concerné
  const mardiDinner = slotIndex(plan, 1, 'Dîner');
  const dej = w.meals.find((m) => m.category === 'Déjeuner' && !plan.days.some((d) => d.meals.some(([, id]) => id === m.id)));
  const cat = P.viewPlan(ctx, P.replacePlanMealAt(plan, 1, mardiDinner, dej.id)).warnings.filter((x) => x.code === 'category');
  assert.equal(cat.length, 1);
  assert.equal(cat[0].level, 'warn');
  assert.equal(cat[0].day, plan.days[1].label);
  assert.match(cat[0].text, new RegExp(`« ${dej.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} » est un repas « Déjeuner » placé sur le créneau « Dîner »`));
  assert.ok(!P.viewPlan(ctx, plan).warnings.some((x) => x.code === 'category'), 'un tirage ne produit jamais cet avertissement');
  // un remplacement proposé ne crée aucun avertissement alimentaire nouveau (seule l'information « déjà dans la semaine » peut apparaître)
  const base = new Set(P.viewPlan(ctx, plan).warnings.map((x) => x.code + x.day));
  plan.days.forEach((d, di) => d.meals.forEach((_, mi) => {
    for (const cand of P.swapCandidates(ctx, plan, di, mi).slice(0, 6)) {
      for (const x of P.viewPlan(ctx, P.replacePlanMealAt(plan, di, mi, cand.id)).warnings) {
        if (['kcal-gap', 'macro-week', 'bonus', 'bonus-take'].includes(x.code)) continue; // l'écart de budget dépend des portions, pas d'une règle alimentaire
        if (x.level === 'info') { assert.equal(x.code, 'repeat-cap'); continue; }
        assert.ok(base.has(x.code + x.day), `${d.label} : avertissement « ${x.code} » après remplacement par ${cand.name}`);
      }
    }
  }));
});
