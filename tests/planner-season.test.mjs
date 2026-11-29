// Saisonnalité dans le Planificateur (lot 2) : le mois de référence (`ctx.month`) filtre le tirage, les échanges, l'audit et la liste de courses.
// Profils fictifs uniquement. Un planning existant garde son propre mois (`plan.month`), jamais celui du contexte.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/calc.js';
import * as P from '../src/planner.js';
import { MONTH_NAMES, mealInSeason, monthsRunsLabel } from '../src/season.js';
import { FICTIVE, FICTIVE_F, plannerCtx, world } from './helpers.mjs';

const PROFILES = { homme: FICTIVE, femme: FICTIVE_F };
const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 1);
const SEEDS_PER_MONTH = 15; // 12 mois × 60 graines × 2 profils prennent 27 s : on garde 15 graines par mois (≈ 8 s) ; la mesure complète à 60 graines est dans la PR
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const July = 7;
const January = 1;

const mealIds = (plan) => plan.days.flatMap((d) => d.meals.map(([, id]) => id));
const foodIdsOfMeal = (m) => m.lines.filter((l) => l.kind === 'food').map((l) => l.id);
const warns = (view, code) => view.warnings.filter((x) => x.code === code);

test('sans mois : mêmes jours que ctx.month = null, plan.month === null (comportement d\'avant le lot)', async () => {
  const w = await world();
  for (const [name, profile] of Object.entries(PROFILES)) {
    const ctx = plannerCtx(w, profile);
    for (const seed of SEEDS.slice(0, 10)) {
      const without = P.generateWeek(ctx, { seed });
      const withNull = P.generateWeek({ ...ctx, month: null }, { seed });
      assert.deepEqual(without.days, withNull.days, `${name} ${seed}`);
      assert.equal(without.month, null);
      assert.equal(withNull.month, null);
      assert.deepEqual(without, withNull);
      assert.equal(P.generateWeek({ ...ctx, month: 13 }, { seed }).month, null, 'mois invalide : pas de filtre');
      assert.deepEqual(P.generateWeek({ ...ctx, month: 13 }, { seed }).days, without.days);
    }
  }
});

test('déterminisme : même graine et même mois = même semaine ; plan.month vaut le mois demandé', async () => {
  const w = await world();
  const ctx = plannerCtx(w, FICTIVE);
  for (const month of [January, July, 12]) {
    for (const seed of SEEDS.slice(0, 5)) {
      const a = P.generateWeek({ ...ctx, month }, { seed });
      const b = P.generateWeek({ ...ctx, month }, { seed });
      assert.deepEqual(a, b);
      assert.equal(a.month, month);
    }
  }
});

test('saison respectée : aucun repas hors saison, aucun créneau vide, aucun avertissement « season », pour chaque mois', async (t) => {
  const w = await world();
  let weeks = 0;
  let warnCount = 0;
  let warnWithoutMonth = 0;
  for (const [name, profile] of Object.entries(PROFILES)) {
    const base = plannerCtx(w, profile);
    for (const seed of SEEDS.slice(0, SEEDS_PER_MONTH)) warnWithoutMonth += P.viewPlan(base, P.generateWeek(base, { seed })).warnings.filter((x) => x.level === 'warn').length;
    for (const month of MONTHS) {
      const ctx = { ...base, month };
      for (const seed of SEEDS.slice(0, SEEDS_PER_MONTH)) {
        const plan = P.generateWeek(ctx, { seed });
        const where = `${name} mois ${month} graine ${seed}`;
        assert.equal(plan.month, month, where);
        for (const id of mealIds(plan)) assert.ok(mealInSeason(w.mealIdx.get(id), month), `${where} : « ${id} » hors saison`);
        const view = P.viewPlan(ctx, plan);
        assert.equal(view.month, month);
        assert.deepEqual(warns(view, 'empty-slot'), [], `${where} : créneau vide`);
        assert.deepEqual(warns(view, 'season'), [], `${where} : avertissement de saison`);
        warnCount += view.warnings.filter((x) => x.level === 'warn').length;
        weeks += 1;
      }
    }
  }
  // Mesure (sans assertion) : avertissements de niveau « warn » avec un mois, et sans mois sur les mêmes graines (référence).
  t.diagnostic(`${weeks} semaines (12 mois × ${SEEDS_PER_MONTH} graines × ${Object.keys(PROFILES).length} profils) : ${warnCount} avertissement(s) « warn » avec mois ; ${warnWithoutMonth} sans mois sur les mêmes graines (attendu : 0)`);
});

test('cas cités : courgette, figue, pamplemousse et clémentine n\'apparaissent jamais hors de leurs mois', async () => {
  const w = await world();
  const banned = [
    { month: July, foods: ['figue', 'pamplemousse'] },
    { month: January, foods: ['courgette', 'figue'] },
    { month: 9, foods: ['pamplemousse', 'clementine'] },
  ];
  for (const { month, foods } of banned) {
    for (const [name, profile] of Object.entries(PROFILES)) {
      const ctx = { ...plannerCtx(w, profile), month };
      for (const seed of SEEDS.slice(0, SEEDS_PER_MONTH)) {
        for (const id of mealIds(P.generateWeek(ctx, { seed }))) {
          const used = foodIdsOfMeal(w.mealIdx.get(id));
          for (const f of foods) assert.ok(!used.includes(f), `${name} ${MONTH_NAMES[month - 1]} : « ${id} » contient ${f}`);
        }
      }
    }
  }
});

test('planning existant figé : régénérer un jour ou changer son type garde le mois du planning, quel que soit ctx.month', async () => {
  const w = await world();
  for (const [name, profile] of Object.entries(PROFILES)) {
    const base = plannerCtx(w, profile);
    for (const seed of SEEDS.slice(0, 6)) {
      const plan = P.generateWeek({ ...base, month: July }, { seed });
      const winter = { ...base, month: January };
      for (const index of [0, 2, 5]) {
        const regen = P.regenerateDay(winter, plan, index, { seed: seed + 1 });
        assert.equal(regen.month, July, 'le planning garde son mois');
        for (const [, id] of regen.days[index].meals) assert.ok(mealInSeason(w.mealIdx.get(id), July), `${name} ${seed} régénération : « ${id} » hors saison en juillet`);
        const other = plan.days[index].dayType === 'repos' ? 'courte' : 'repos';
        const typed = P.setDayType(winter, plan, index, other, { seed: seed + 2 });
        assert.equal(typed.days[index].dayType, other);
        assert.equal(typed.month, July);
        for (const [, id] of typed.days[index].meals) assert.ok(mealInSeason(w.mealIdx.get(id), July), `${name} ${seed} type ${other} : « ${id} » hors saison en juillet`);
        // Le contexte d'un autre mois donne exactement le même résultat que le contexte de juillet : ctx.month est ignoré.
        assert.deepEqual(regen, P.regenerateDay({ ...base, month: July }, plan, index, { seed: seed + 1 }));
        assert.deepEqual(regen, P.regenerateDay(base, plan, index, { seed: seed + 1 }), 'sans mois dans le contexte : idem');
      }
    }
  }
});

test('planning d\'avant le lot (sans month) : régénération, changement de type et lecture sans filtre, même si ctx.month est défini', async () => {
  const w = await world();
  const base = plannerCtx(w, FICTIVE);
  for (const seed of SEEDS.slice(0, 5)) {
    const legacy = P.generateWeek(base, { seed });
    delete legacy.month; // forme enregistrée avant le lot
    const reread = P.sanitizePlan(JSON.parse(JSON.stringify(legacy)));
    assert.equal(reread.month, null);
    for (const month of [January, July]) {
      const ctx = { ...base, month };
      assert.deepEqual(P.regenerateDay(ctx, reread, 1, { seed: 99 }), P.regenerateDay(base, reread, 1, { seed: 99 }), `ctx.month ${month} ignoré`);
      assert.deepEqual(P.setDayType(ctx, reread, 3, 'repos', { seed: 5 }), P.setDayType(base, reread, 3, 'repos', { seed: 5 }));
      const view = P.viewPlan(ctx, reread);
      assert.equal(view.month, null);
      assert.deepEqual(warns(view, 'season'), [], 'aucun avertissement de saison sans mois');
      assert.ok(view.shopping.groups.every((g) => g.items.every((e) => e.outOfSeason === false)));
      assert.deepEqual(view, P.viewPlan(base, reread), 'même lecture avec ou sans ctx.month');
    }
  }
});

/** Un repas d'hiver (hors saison en juillet) et un repas de saison en juillet, tous deux complets. */
const pickMeals = (w) => {
  const complete = w.meals.filter((m) => !m.incomplete);
  return {
    winter: complete.filter((m) => m.category === 'Dîner' && Array.isArray(m.seasonMonths) && m.seasonMonths.length && !m.seasonMonths.includes(July)),
    summer: complete.filter((m) => m.category === 'Dîner' && Array.isArray(m.seasonMonths) && m.seasonMonths.includes(July)),
  };
};

test('échanges : jamais de suggestion hors saison ; pastille « hors saison en juillet » pour un repas d\'hiver choisi à la main', async () => {
  const w = await world();
  const ctx = plannerCtx(w, FICTIVE);
  const { winter, summer } = pickMeals(w);
  assert.ok(winter.length > 0 && summer.length > 0, 'le recueil contient des dîners d\'hiver et d\'été');
  for (const seed of SEEDS.slice(0, 5)) {
    const plan = P.generateWeek({ ...ctx, month: July }, { seed });
    plan.days.forEach((d, dayIndex) => d.meals.forEach((_, mealIndex) => {
      for (const m of P.swapCandidates({ ...ctx, month: January }, plan, dayIndex, mealIndex)) assert.ok(mealInSeason(m, July), `suggestion hors saison : ${m.name}`);
    }));
    const dinner = plan.days.findIndex((d) => d.meals.some(([slot]) => slot === 'Dîner'));
    const at = plan.days[dinner].meals.findIndex(([slot]) => slot === 'Dîner');
    for (const m of winter.slice(0, 5)) {
      const issues = P.swapIssues(ctx, plan, dinner, at, m);
      assert.deepEqual(issues.filter((i) => i.code === 'season'), [{ code: 'season', level: 'warn', label: 'hors saison en juillet' }], m.name);
    }
    for (const m of summer.slice(0, 5)) assert.ok(!P.swapIssues(ctx, plan, dinner, at, m).some((i) => i.code === 'season'), m.name);
    // Un planning sans mois ne signale jamais la saison.
    const legacy = { ...plan, month: null };
    for (const m of winter.slice(0, 5)) assert.ok(!P.swapIssues(ctx, legacy, dinner, at, m).some((i) => i.code === 'season'));
  }
});

test('audit : un repas hors saison choisi à la main produit un avertissement « season » pour le bon jour, avec le nom et les mois de saison', async () => {
  const w = await world();
  const ctx = plannerCtx(w, FICTIVE);
  const { winter } = pickMeals(w);
  const plan = P.generateWeek({ ...ctx, month: July }, { seed: SEEDS[3] });
  const dayIndex = plan.days.findIndex((d) => d.meals.some(([slot]) => slot === 'Dîner'));
  const mealIndex = plan.days[dayIndex].meals.findIndex(([slot]) => slot === 'Dîner');
  const bad = winter[0];
  const swapped = P.replacePlanMealAt(plan, dayIndex, mealIndex, bad.id);
  const view = P.viewPlan(ctx, swapped); // ctx sans mois : c'est plan.month (juillet) qui s'applique
  const found = warns(view, 'season');
  assert.equal(found.length, 1);
  assert.equal(found[0].day, plan.days[dayIndex].label);
  assert.equal(found[0].level, 'warn');
  assert.ok(found[0].text.includes(bad.name), found[0].text);
  assert.ok(found[0].text.includes('juillet'), found[0].text);
  assert.ok(found[0].text.includes(monthsRunsLabel(bad.seasonMonths)), found[0].text);
  // Les repas retirés ne sont pas audités.
  const removed = P.removeMealAt(swapped, dayIndex, mealIndex);
  assert.deepEqual(warns(P.viewPlan(ctx, removed), 'season'), []);
  // Même planning sans mois : aucun avertissement de saison.
  assert.deepEqual(warns(P.viewPlan(ctx, { ...swapped, month: null }), 'season'), []);
});

test('liste de courses : outOfSeason hors fenêtre, false dans la fenêtre et sans mois ; shoppingToText n\'ajoute « (hors saison) » que sur ces lignes', async () => {
  const fict = { id: 'perso-fraise', name: 'Fraise fictive', type: 'Fruits', state: 'tel quel', unit: 'g', per100: { kcal: 35, protein: 1, carbs: 7, fat: 0.3, fiber: 2 }, estimated: false, season: 'ete', months: [5, 6, 7] };
  const free = { id: 'perso-libre', name: 'Aliment libre fictif', type: 'Fruits', state: 'tel quel', unit: 'g', per100: { kcal: 50, protein: 1, carbs: 10, fat: 0.3, fiber: 1 }, estimated: false };
  const w = await world({ perso: [fict, free] });
  const meal = C.resolveMeal({ id: 'perso-m', name: 'Mon repas fictif', category: 'Collation', contexts: ['Jour de repos'], tags: [], time: 5, items: [['perso-fraise', 120], ['perso-libre', 80]], internal: [], prep: 'p', variant: 'v', origin: 'perso' }, w.ctx);
  assert.deepEqual(meal.seasonMonths, [5, 6, 7]);
  const days = [{ factor: 1, items: [{ slot: 'Collation', id: meal.id, meal }] }];
  const entry = (shopping, id) => shopping.groups.flatMap((g) => g.items).find((e) => e.id === id);
  const list = (extra, d = days) => P.shoppingList({ config: w.config, ...extra }, d);
  const at = (month) => list({ month });
  assert.equal(entry(at(6), 'perso-fraise').outOfSeason, false, 'dans la fenêtre');
  assert.equal(entry(at(1), 'perso-fraise').outOfSeason, true, 'hors fenêtre');
  assert.equal(entry(at(1), 'perso-libre').outOfSeason, false, 'aliment sans fenêtre');
  assert.equal(entry(list({}), 'perso-fraise').outOfSeason, false, 'sans mois');
  assert.equal(entry(list({ month: null }), 'perso-fraise').outOfSeason, false);
  assert.equal(entry(list({ month: 13 }), 'perso-fraise').outOfSeason, false, 'mois invalide');
  const lines = P.shoppingToText(at(1)).split('\n');
  assert.deepEqual(lines.filter((l) => l.endsWith(' (hors saison)')), ['- 120 g Fraise fictive (hors saison)']);
  assert.ok(lines.includes('- 80 g Aliment libre fictif'), 'les autres lignes ne changent pas');
  assert.ok(!P.shoppingToText(at(6)).includes('hors saison'));
  // Cumul : hors saison dès qu'une ligne l'est (ici une seule recette, deux jours : toujours hors saison).
  assert.equal(entry(list({ month: 1 }, [days[0], { ...days[0], factor: 2 }]), 'perso-fraise').outOfSeason, true);
});

test('liste de courses d\'un planning de juillet : les aliments de saison ne sont jamais signalés (viewPlan, mois du planning)', async () => {
  const w = await world();
  const ctx = plannerCtx(w, FICTIVE);
  for (const seed of SEEDS.slice(0, 5)) {
    const plan = P.generateWeek({ ...ctx, month: July }, { seed });
    const view = P.viewPlan({ ...ctx, month: January }, plan); // ctx.month ignoré
    for (const g of view.shopping.groups) for (const e of g.items) assert.equal(e.outOfSeason, false, `${e.name} (graine ${seed})`);
  }
});

test('sanitizePlan : month valide conservé ; 13, 0, 2.5, \'5\', null ou absent donnent null ; aller-retour identique', async () => {
  const w = await world();
  const ctx = { ...plannerCtx(w, FICTIVE), month: 11 };
  const plan = P.generateWeek(ctx, { seed: 5 });
  assert.equal(plan.month, 11);
  assert.deepEqual(P.sanitizePlan(JSON.parse(JSON.stringify(plan))), plan);
  assert.equal(JSON.stringify(P.sanitizePlan(JSON.parse(JSON.stringify(plan)))), JSON.stringify(plan), 'même ordre de clés');
  const day = { label: 'Lundi', dayType: 'courte', seed: 1, meals: [] };
  for (const month of [1, 7, 12]) assert.equal(P.sanitizePlan({ days: [day], month }).month, month);
  for (const month of [13, 0, 2.5, '5', null, undefined, NaN, -1, [], {}]) assert.equal(P.sanitizePlan({ days: [day], month }).month, null, String(month));
  assert.equal(P.sanitizePlan({ days: [day] }).month, null, 'absent');
});

test('withPlanMonth : le mois du planning remplace celui du contexte (le contexte est rendu tel quel si le mois est le même)', () => {
  const ctx = { month: 3, x: 1 };
  assert.equal(P.withPlanMonth(ctx, { month: 3 }), ctx);
  assert.deepEqual(P.withPlanMonth(ctx, { month: 8 }), { month: 8, x: 1 });
  assert.deepEqual(P.withPlanMonth(ctx, { month: null }), { month: null, x: 1 });
  assert.deepEqual(P.withPlanMonth(ctx, {}), { month: null, x: 1 }, 'planning ancien');
  assert.equal(ctx.month, 3, 'le contexte d\'origine n\'est pas modifié');
});
