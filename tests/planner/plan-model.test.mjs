import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { effectiveWeek } from '../../src/week.js';
import { FICTIVE, near, plannerCtx, world } from '../helpers.mjs';

const day1 = (o = {}) => ({ label: 'Lundi', active: 375, cheat: false, seed: 1, meals: [], ...o });

/** Le même planning avec un ajustement de semaine et des ajustements de jours (`days` : { indice: valeur }). */
const withAdjust = (plan, week, days = {}) => ({ ...plan, adjust: week, days: plan.days.map((d, i) => ({ ...d, adjust: days[i] ?? d.adjust })) });

test('sanitizePlan : relecture sûre d\'un planning enregistré', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const plan = P.generateWeek(ctx, { seed: 5 });
  assert.deepEqual(P.sanitizePlan(JSON.parse(JSON.stringify(plan))), plan);
  assert.equal(P.sanitizePlan(null), null);
  assert.equal(P.sanitizePlan('texte'), null);
  assert.equal(P.sanitizePlan({ days: [] }), null);
  assert.equal(P.sanitizePlan({ days: Array(15).fill({ label: 'a', active: 0, cheat: false }) }), null);
  assert.equal(P.sanitizePlan({ days: [{ label: 'Lundi', active: 'x', meals: [] }] }), null, 'calories actives illisibles');
  assert.equal(P.sanitizePlan({ days: [{ label: 'Lundi', meals: [] }] }), null, 'jour sans calories actives (ancien format : converti par la migration, pas ici)');
  assert.equal(P.sanitizePlan({ days: [{ label: '', active: 0, cheat: false }] }), null);
  const dirty = P.sanitizePlan({ seed: -3, pirate: 1, days: [{ label: 'Lundi', active: 375, cheat: false, seed: 'x', meals: [['Dîner', 'a'], ['Dîner'], [3, 'b'], 'c', null, ['Déjeuner', 'd', 'extra']] }] });
  assert.deepEqual(dirty, { v: 2, seed: 0, month: null, adjust: 1, days: [{ label: 'Lundi', active: 375, cheat: false, seed: 0, adjust: 1, meals: [['Dîner', 'a'], ['Déjeuner', 'd']], removed: [] }] });
  const clamp = P.sanitizePlan({ days: [day1({ active: 99999.4, cheat: 'oui' }), day1({ active: -20 }), day1({ active: 374.6, cheat: true })] }, { activeMax: 6000 });
  assert.deepEqual(clamp.days.map((d) => [d.active, d.cheat]), [[6000, false], [0, false], [375, true]], 'calories actives entières bornées, cheat booléen strict');
});

test('semaine type : le contexte porte la semaine effective { label, active, cheat } (plus de kcal de référence)', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  assert.deepEqual(ctx.week.map((x) => x.label), ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']);
  assert.equal(ctx.week[2].cheat, true);
  assert.deepEqual(ctx.week, w.days.week);
  assert.equal(P.weekTypes, undefined, 'plus de types de journée');
  assert.equal(P.referenceKcal, undefined, 'la journée type ne sert plus de référence de kcal');
  assert.equal(ctx.reference, undefined);
  assert.equal(ctx.targets, undefined);
});

test('semaine type personnalisée : le planificateur l\'utilise pour une nouvelle génération, un planning existant ne change pas', async () => {
  const w = await world();
  const mine = [[1500, false], [0, false], [1125, false], [375, false], [0, false], [0, false], [375, true]].map(([active, cheat]) => ({ active, cheat }));
  const custom = effectiveWeek(w.days.week, mine);
  const base = plannerCtx(w);
  const ctx = { ...base, week: custom };
  assert.deepEqual(custom.map((x) => x.label), base.week.map((x) => x.label), 'mêmes libellés de jours');
  const existing = P.generateWeek(base, { seed: 11 });
  const snap = JSON.stringify(existing);
  const fresh = P.generateWeek(ctx, { seed: 11 });
  assert.deepEqual(fresh.days.map((d) => [d.active, d.cheat]), mine.map((x) => [x.active, x.cheat]));
  assert.deepEqual(existing.days.map((d) => [d.active, d.cheat]), base.week.map((x) => [x.active, x.cheat]), 'le planning existant garde ses jours');
  assert.equal(JSON.stringify(existing), snap, 'le planning existant n\'est pas modifié');
  // le bouton « Semaine type » du planificateur compare au contexte : ni identique à l'ancienne semaine, ni à la nouvelle
  const sameAsTemplate = (c, plan) => plan.days.every((d, i) => d.active === c.week[i].active && d.cheat === c.week[i].cheat);
  assert.equal(sameAsTemplate(base, existing), true);
  assert.equal(sameAsTemplate(ctx, existing), false);
  assert.equal(sameAsTemplate(ctx, fresh), true);
  // règles tenues sur la semaine personnalisée (jour de cheat meal compris), avec et sans profil
  for (const profile of [FICTIVE, null]) {
    const c = { ...plannerCtx(w, profile), week: ctx.week };
    const view = P.viewPlan(c, P.generateWeek(c, { seed: 5 }));
    assert.equal(view.days.length, 7);
    assert.ok(view.week.legumes.count >= w.config.planner.rules.minLegumeMeals, 'légumineuses');
    if (profile) near(assert, view.week.budgetTotal, view.week.expenditure + view.week.unrepaid, 1e-6);
  }
});

test('modèle du planning : generateWeek et sanitizePlan produisent la même forme (adjust ×1, removed vide, graines internes)', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const plan = P.generateWeek(ctx, { seed: 4 });
  assert.equal(plan.v, 2);
  assert.equal(P.PLAN_VERSION, 2);
  assert.equal(plan.adjust, 1);
  for (const d of plan.days) { assert.equal(d.adjust, 1); assert.deepEqual(d.removed, []); assert.ok(Number.isInteger(d.seed)); }
  const opts = { adjust: w.config.planner.adjust };
  assert.deepEqual(P.sanitizePlan(JSON.parse(JSON.stringify(plan)), opts), plan);
  const view = P.viewPlan(ctx, plan);
  assert.equal(view.week.adjust, 1);
  assert.ok(!('seed' in view), 'la graine n\'est plus exposée à l\'interface');
  for (const d of view.days) { assert.equal(d.mult, 1); assert.equal(d.base, d.factor); assert.ok(!('goal' in d)); assert.deepEqual(d.removedItems, []); }
});

test('sanitizePlan : anciennes formes, valeurs hors plage (bornées par config.planner.adjust), removed invalide', async () => {
  const w = await world();
  const opts = { adjust: w.config.planner.adjust };
  const old = { v: 2, seed: 5, days: [{ label: 'Lundi', active: 375, cheat: false, seed: 7, meals: [['Dîner', 'a']] }] }; // sans month, adjust ni removed
  assert.deepEqual(P.sanitizePlan(old, opts), { v: 2, seed: 5, month: null, adjust: 1, days: [{ label: 'Lundi', active: 375, cheat: false, seed: 7, adjust: 1, meals: [['Dîner', 'a']], removed: [] }] });
  const day = day1;
  const wild = P.sanitizePlan({ adjust: 9, days: [day({ adjust: 0.1 }), day({ adjust: 9 }), day({ adjust: 'x' }), day({ adjust: -2 }), day({ adjust: NaN }), day({ adjust: 1.234 })] }, opts);
  assert.equal(wild.adjust, w.config.planner.adjust.week.max);
  assert.deepEqual(wild.days.map((d) => d.adjust), [w.config.planner.adjust.day.min, w.config.planner.adjust.day.max, 1, 1, 1, 1.23]);
  assert.equal(P.sanitizePlan({ adjust: 0.1, days: [day()] }, opts).adjust, w.config.planner.adjust.week.min);
  assert.equal(P.sanitizePlan({ adjust: 0.9, days: [day()] }, opts).adjust, 0.9);
  assert.equal(P.sanitizePlan({ adjust: 'non', days: [day()] }, opts).adjust, 1);
  // sans la config (lecture d'une sauvegarde avant le chargement) : seuls les nombres positifs sont gardés, la plage est revalidée ensuite
  assert.equal(P.sanitizePlan({ adjust: 9, days: [day({ adjust: -1 })] }).adjust, 9);
  assert.equal(P.sanitizePlan({ adjust: 9, days: [day({ adjust: -1 })] }).days[0].adjust, 1);
  const bad = P.sanitizePlan({ days: [day({ removed: [['Dîner', 'a'], ['Dîner'], [1, 'b'], 'c', null, ['Déjeuner', 'd', 'x']] }), day({ removed: 'non' }), day({})] }, opts);
  assert.deepEqual(bad.days.map((d) => d.removed), [[['Dîner', 'a'], ['Déjeuner', 'd']], [], []]);
});

test('persistance : un planning ajusté avec des repas retirés est identique après relecture (stockage du navigateur)', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const opts = { adjust: w.config.planner.adjust };
  let plan = withAdjust(P.generateWeek(ctx, { seed: 8 }), 0.93, { 0: 1.27, 3: 0.64, 5: 1.5 });
  plan = P.removeMealAt(P.removeMealAt(P.removeMealAt(plan, 0, 1), 3, 0), 5, 2);
  assert.equal(plan.days[0].removed.length, 1);
  const reread = P.sanitizePlan(JSON.parse(JSON.stringify(plan)), opts);
  assert.deepEqual(reread, plan);
  assert.deepEqual(P.viewPlan(ctx, reread), P.viewPlan(ctx, plan), 'même lecture : semaine, ajustements et repas retirés identiques');
});
