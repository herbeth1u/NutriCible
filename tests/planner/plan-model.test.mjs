import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { effectiveWeek } from '../../src/week.js';
import { FICTIVE, near, plannerCtx, world } from '../helpers.mjs';

/** Le même planning avec un ajustement de semaine et des ajustements de jours (`days` : { indice: valeur }). */
const withAdjust = (plan, week, days = {}) => ({ ...plan, adjust: week, days: plan.days.map((d, i) => ({ ...d, adjust: days[i] ?? d.adjust })) });

test('sanitizePlan : relecture sûre d\'un planning enregistré', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const plan = P.generateWeek(ctx, { seed: 5 });
  const ids7 = w.config.dayTypes.map((t) => t.id);
  assert.deepEqual(P.sanitizePlan(JSON.parse(JSON.stringify(plan)), { dayTypeIds: ids7 }), plan);
  assert.equal(P.sanitizePlan(null), null);
  assert.equal(P.sanitizePlan('texte'), null);
  assert.equal(P.sanitizePlan({ days: [] }), null);
  assert.equal(P.sanitizePlan({ days: Array(15).fill({ label: 'a', dayType: 'repos' }) }), null);
  assert.equal(P.sanitizePlan({ days: [{ label: 'Lundi', dayType: 'inconnu', meals: [] }] }, { dayTypeIds: ids7 }), null, 'type de journée inconnu');
  assert.equal(P.sanitizePlan({ days: [{ label: '', dayType: 'repos' }] }), null);
  const dirty = P.sanitizePlan({ seed: -3, pirate: 1, days: [{ label: 'Lundi', dayType: 'courte', seed: 'x', meals: [['Dîner', 'a'], ['Dîner'], [3, 'b'], 'c', null, ['Déjeuner', 'd', 'extra']] }] }, { dayTypeIds: ids7 });
  assert.deepEqual(dirty, { v: 1, seed: 0, month: null, adjust: 1, days: [{ label: 'Lundi', dayType: 'courte', seed: 0, adjust: 1, meals: [['Dîner', 'a'], ['Déjeuner', 'd']], removed: [] }] });
});

test('semaine type et référence : types de journée de days.json, kcal de la journée type', async () => {
  const w = await world();
  const wt = P.weekTypes(w.days.week, w.days.days);
  assert.deepEqual(wt.map((x) => x.label), ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']);
  assert.equal(wt[2].dayType, 'cheat');
  const ref = P.referenceKcal(w.days.days, w.mealIdx);
  assert.deepEqual(Object.keys(ref).sort(), [...new Set(w.days.days.map((d) => d.dayType))].sort());
  assert.ok(ref.cheat > 2900 && ref.cheat < 3100);
});

test('semaine type personnalisée : le planificateur l\'utilise pour une nouvelle génération, un planning existant ne change pas', async () => {
  const w = await world();
  const dayIds = w.days.days.map((d) => d.id);
  const mine = ['j-longue', 'j-repos', 'j-moyenne', 'j-courte', 'j-dimanche', 'j-veille-longue', 'j-cheat'];
  const custom = effectiveWeek(w.days.week, mine, dayIds);
  const base = plannerCtx(w);
  const ctx = { ...base, week: P.weekTypes(custom, w.days.days) };
  assert.deepEqual(P.weekTypes(custom, w.days.days).map((x) => x.dayType), ['longue', 'repos', 'moyenne', 'courte', 'dimanche', 'veille-longue', 'cheat']);
  assert.deepEqual(P.weekTypes(custom, w.days.days).map((x) => x.label), base.week.map((x) => x.label), 'mêmes libellés de jours');
  const existing = P.generateWeek(base, { seed: 11 });
  const snap = JSON.stringify(existing);
  const fresh = P.generateWeek(ctx, { seed: 11 });
  assert.deepEqual(fresh.days.map((d) => d.dayType), ['longue', 'repos', 'moyenne', 'courte', 'dimanche', 'veille-longue', 'cheat']);
  assert.deepEqual(existing.days.map((d) => d.dayType), base.week.map((x) => x.dayType), 'le planning existant garde ses types');
  assert.equal(JSON.stringify(existing), snap, 'le planning existant n\'est pas modifié');
  // le bouton « Semaine type » du planificateur compare au contexte : ni identique à l'ancienne semaine, ni à la nouvelle
  const sameAsTemplate = (c, plan) => plan.days.every((d, i) => d.dayType === c.week[i].dayType);
  assert.equal(sameAsTemplate(base, existing), true);
  assert.equal(sameAsTemplate(ctx, existing), false);
  assert.equal(sameAsTemplate(ctx, fresh), true);
  // règles tenues sur la semaine personnalisée (jour fixe compris), avec et sans profil
  for (const profile of [FICTIVE, null]) {
    const c = { ...plannerCtx(w, profile), week: ctx.week };
    const view = P.viewPlan(c, P.generateWeek(c, { seed: 5 }));
    assert.equal(view.days.length, 7);
    assert.ok(view.week.legumes.count >= w.config.planner.rules.minLegumeMeals, 'légumineuses');
    if (profile) near(assert, view.week.budgetTotal, view.week.expenditure, 1e-6);
  }
});

test('modèle du planning : generateWeek et sanitizePlan produisent la même forme (adjust ×1, removed vide, graines internes)', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const plan = P.generateWeek(ctx, { seed: 4 });
  assert.equal(plan.v, 1);
  assert.equal(P.PLAN_VERSION, 1);
  assert.equal(plan.adjust, 1);
  for (const d of plan.days) { assert.equal(d.adjust, 1); assert.deepEqual(d.removed, []); assert.ok(Number.isInteger(d.seed)); }
  const opts = { dayTypeIds: w.config.dayTypes.map((t) => t.id), adjust: w.config.planner.adjust };
  assert.deepEqual(P.sanitizePlan(JSON.parse(JSON.stringify(plan)), opts), plan);
  const view = P.viewPlan(ctx, plan);
  assert.equal(view.week.adjust, 1);
  assert.ok(!('seed' in view), 'la graine n\'est plus exposée à l\'interface');
  for (const d of view.days) { assert.equal(d.mult, 1); assert.equal(d.base, d.factor); assert.ok(!('goal' in d)); assert.deepEqual(d.removedItems, []); }
});

test('sanitizePlan : anciennes formes, valeurs hors plage (bornées par config.planner.adjust), removed invalide', async () => {
  const w = await world();
  const opts = { dayTypeIds: w.config.dayTypes.map((t) => t.id), adjust: w.config.planner.adjust };
  const old = { v: 1, seed: 5, days: [{ label: 'Lundi', dayType: 'courte', seed: 7, meals: [['Dîner', 'a']] }] };
  assert.deepEqual(P.sanitizePlan(old, opts), { v: 1, seed: 5, month: null, adjust: 1, days: [{ label: 'Lundi', dayType: 'courte', seed: 7, adjust: 1, meals: [['Dîner', 'a']], removed: [] }] });
  const day = (o) => ({ label: 'Lundi', dayType: 'courte', seed: 1, meals: [], ...o });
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
  const opts = { dayTypeIds: w.config.dayTypes.map((t) => t.id), adjust: w.config.planner.adjust };
  let plan = withAdjust(P.generateWeek(ctx, { seed: 8 }), 0.93, { 0: 1.27, 3: 0.64, 5: 1.5 });
  plan = P.removeMealAt(P.removeMealAt(P.removeMealAt(plan, 0, 1), 3, 0), 5, 2);
  assert.equal(plan.days[0].removed.length, 1);
  const reread = P.sanitizePlan(JSON.parse(JSON.stringify(plan)), opts);
  assert.deepEqual(reread, plan);
  assert.deepEqual(P.viewPlan(ctx, reread), P.viewPlan(ctx, plan), 'même lecture : semaine, ajustements et repas retirés identiques');
});
