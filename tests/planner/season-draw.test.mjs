// Saisonnalité dans le Planificateur (lot 2) : le mois de référence (`ctx.month`) filtre le tirage, les échanges, l'audit et la liste de courses.
// Profils fictifs uniquement. Un planning existant garde son propre mois (`plan.month`), jamais celui du contexte.

import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { MONTH_NAMES, mealInSeason } from '../../src/season.js';
import { FICTIVE, FICTIVE_F, plannerCtx, world } from '../helpers.mjs';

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

test('cas cités : courgette, figue, pamplemousse, clémentine et brocoli n\'apparaissent jamais hors de leurs mois', async () => {
  const w = await world();
  const banned = [
    { month: July, foods: ['figue', 'pamplemousse'] },
    { month: January, foods: ['courgette', 'figue'] },
    { month: 9, foods: ['pamplemousse', 'clementine'] },
    { month: 12, foods: ['brocoli'] }, // saison du brocoli : juin à novembre, absent de décembre à mai
    { month: 3, foods: ['brocoli'] },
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

test('planning existant figé : régénérer un jour ou changer ses calories actives garde le mois du planning, quel que soit ctx.month', async () => {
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
        const other = plan.days[index].active === 0 ? 375 : 0;
        const typed = P.setDayActive(winter, plan, index, other, { seed: seed + 2 });
        assert.equal(typed.days[index].active, other);
        assert.equal(typed.month, July);
        for (const [, id] of typed.days[index].meals) assert.ok(mealInSeason(w.mealIdx.get(id), July), `${name} ${seed} ${other} kcal actives : « ${id} » hors saison en juillet`);
        // Le contexte d'un autre mois donne exactement le même résultat que le contexte de juillet : ctx.month est ignoré.
        assert.deepEqual(regen, P.regenerateDay({ ...base, month: July }, plan, index, { seed: seed + 1 }));
        assert.deepEqual(regen, P.regenerateDay(base, plan, index, { seed: seed + 1 }), 'sans mois dans le contexte : idem');
      }
    }
  }
});

test('planning d\'avant le lot (sans month) : régénération, changement de calories actives et lecture sans filtre, même si ctx.month est défini', async () => {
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
      assert.deepEqual(P.setDayActive(ctx, reread, 3, 0, { seed: 5 }), P.setDayActive(base, reread, 3, 0, { seed: 5 }));
      const view = P.viewPlan(ctx, reread);
      assert.equal(view.month, null);
      assert.deepEqual(warns(view, 'season'), [], 'aucun avertissement de saison sans mois');
      assert.ok(view.shopping.groups.every((g) => g.items.every((e) => e.outOfSeason === false)));
      assert.deepEqual(view, P.viewPlan(base, reread), 'même lecture avec ou sans ctx.month');
    }
  }
});
