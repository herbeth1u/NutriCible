import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { FICTIVE, plannerCtx, world } from '../helpers.mjs';

const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 1);
/** Variété de la semaine : plafond par repas, jamais deux fois le même jour, plancher de repas distincts (hors jours fixes). */
function assertVariety(plan, config, where) {
  const v = config.planner.variety;
  const count = new Map();
  for (const d of plan.days) {
    assert.equal(new Set(d.meals.map(([, id]) => id)).size, d.meals.length, `${where} : un repas deux fois le ${d.label}`);
    for (const [, id] of d.meals) count.set(id, (count.get(id) ?? 0) + 1);
  }
  for (const [id, n] of count) assert.ok(n <= v.maxPerMeal, `${where} : ${id} ${n} fois`);
  const regular = plan.days.filter((d) => !P.isFixedType(config, d.dayType)).flatMap((d) => d.meals.map(([, id]) => id));
  assert.ok(new Set(regular).size / regular.length >= v.minDistinctShare - 1e-9, `${where} : ${new Set(regular).size} repas distincts sur ${regular.length}`);
}
const codes = (view) => view.warnings.map((x) => x.code);
/** Repas à légumineuses d'un planning lu par viewPlan : nombre total et nombre de jours distincts. */
const legumes = (view, config) => {
  const perDay = view.days.map((d) => d.items.filter((it) => it.meal && P.isLegume(it.meal, config)).length);
  return { meals: perDay.reduce((a, b) => a + b, 0), days: perDay.filter((n) => n > 0).length };
};

test('contrainte impossible : quatre jours de cheat meal pour deux repas → ils reviennent (normal, sous le plafond), aucun jour vide', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const types = ['cheat', 'cheat', 'repos', 'cheat', 'repos', 'cheat', 'dimanche'];
  const plan = P.generateWeek(ctx, { seed: 2, dayTypes: types });
  const view = P.viewPlan(ctx, plan);
  const cheats = plan.days.filter((d) => d.dayType === 'cheat').map((d) => d.meals[0][1]);
  assert.equal(new Set(cheats).size, 2, 'les deux cheat meals servent, deux fois chacun');
  assert.ok(!codes(view).includes('repeat'), 'plus d\'information « repeat » : une répétition est normale');
  assert.ok(!codes(view).includes('repeat-cap'), 'deux fois chacun : sous le plafond');
  assert.ok(view.days.every((d) => d.items.length >= P.slotsFor(ctx, d.dayType).length - P.optionalSlots(ctx, d.dayType).length), 'aucun jour vide : la répétition est préférée au créneau vide');
});

test('contrainte impossible : sept jours de cheat meal pour deux repas → au-delà du plafond, information « repeat-cap »', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed: 2, dayTypes: Array(7).fill('cheat') }));
  const caps = view.warnings.filter((x) => x.code === 'repeat-cap');
  assert.ok(caps.length >= 1 && caps.every((x) => x.level === 'info' && x.day === null && x.text.includes('fois dans la semaine')));
  assert.ok(view.days.every((d) => d.items.length === 1));
});

test('sept jours de sortie longue : assez de repas sous les seuils numériques et leur relâchement, variété tenue sans avertissement', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  for (const seed of [2, 3, 4, 5]) {
    const plan = P.generateWeek(ctx, { seed, dayTypes: Array(7).fill('longue') });
    const view = P.viewPlan(ctx, plan);
    assert.ok(!codes(view).some((c) => ['repeat', 'repeat-cap', 'variety', 'empty-slot'].includes(c)), `graine ${seed}`);
    assert.ok(view.days.every((d) => d.items.length >= 5), `graine ${seed} : les 5 créneaux obligatoires`); // la collation est optionnelle : 6 repas, ou 5 quand sa marge de kcal est épuisée
    assertVariety(plan, w.config, `graine ${seed}`);
  }
});

test('contrainte impossible : sans saumon dans le recueil → avertissement, le reste du planning est généré', async () => {
  const w = await world();
  const meals = w.meals.filter((m) => !P.isSalmon(m, w.config));
  const ctx = plannerCtx(w, FICTIVE, { meals });
  const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed: 6 }));
  assert.ok(codes(view).includes('salmon'));
  assert.equal(view.days.length, 7);
  assert.ok(view.days.every((d) => d.items.length >= P.slotsFor(ctx, d.dayType).length - P.optionalSlots(ctx, d.dayType).length));
});

test('contrainte impossible : sans légumineuses → un seul avertissement, de semaine (pas un par jour)', async () => {
  const w = await world();
  const meals = w.meals.filter((m) => !P.isLegume(m, w.config));
  const ctx = plannerCtx(w, FICTIVE, { meals });
  const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed: 6 }));
  const legume = view.warnings.filter((x) => x.code === 'legume');
  assert.equal(legume.length, 1);
  assert.equal(legume[0].day, null);
  assert.deepEqual(view.week.legumes, { count: 0, min: 4 });
  assert.match(legume[0].text, /Aucun repas avec légumineuses cette semaine \(minimum 4\)/);
});

test('légumineuses : sous le minimum, un seul avertissement de semaine qui donne le nombre de repas', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const plan = P.generateWeek(ctx, { seed: 6 });
  const idx = new Map(w.meals.map((m) => [m.id, m]));
  const other = w.meals.filter((m) => !P.isLegume(m, w.config));
  // retire les repas à légumineuses d'un planning en les remplaçant par un repas sans légumineuse de la même catégorie, sauf trois d'entre eux
  let kept = 0;
  const thin = JSON.parse(JSON.stringify(plan));
  for (const d of thin.days) d.meals = d.meals.map(([slot, id]) => {
    if (!P.isLegume(idx.get(id), w.config) || (kept < 3 && (kept += 1))) return [slot, id];
    return [slot, other.find((m) => m.category === slot && !m.cheat)?.id ?? id];
  });
  const view = P.viewPlan(ctx, thin);
  assert.equal(view.week.legumes.count, 3);
  const legume = view.warnings.filter((x) => x.code === 'legume');
  assert.equal(legume.length, 1);
  assert.equal(legume[0].text, 'Seulement 3 repas avec légumineuses cette semaine (minimum 4).');
});

test('légumineuses : minLegumeMeals est lu dans la config (0 : aucune exigence ni avertissement ; 2 : deux jours suffisent)', async () => {
  const w = await world();
  const meals = w.meals.filter((m) => !P.isLegume(m, w.config));
  const none = plannerCtx(w, FICTIVE, { meals });
  const cfg = (n) => ({ ...w.config, planner: { ...w.config.planner, rules: { ...w.config.planner.rules, minLegumeMeals: n } } });
  const zero = { ...none, config: cfg(0) };
  assert.ok(!codes(P.viewPlan(zero, P.generateWeek(zero, { seed: 6 }))).includes('legume'));
  const two = { ...plannerCtx(w, FICTIVE), config: cfg(2) };
  for (const seed of SEEDS.slice(0, 20)) {
    const view = P.viewPlan(two, P.generateWeek(two, { seed }));
    const lg = legumes(view, w.config);
    assert.ok(lg.meals >= 2 && lg.days >= 2, `graine ${seed}`);
    assert.deepEqual(view.week.legumes, { count: lg.meals, min: 2 });
  }
});

test('contrainte impossible : seuls des abats en dîner → un seul repas d\'abats, créneaux vides signalés', async () => {
  const w = await world();
  const meals = w.meals.filter((m) => m.category !== 'Dîner' || P.isOffal(m, w.config));
  const ctx = plannerCtx(w, FICTIVE, { meals });
  const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed: 6 }));
  assert.ok(view.days.flatMap((d) => d.items).filter((it) => P.isOffal(it.meal, w.config)).length <= 1);
  assert.ok(codes(view).includes('empty-slot'));
});

test('avertissements : repas introuvable ou incomplet, budget hors de portée', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const plan = P.generateWeek(ctx, { seed: 12 });
  const broken = JSON.parse(JSON.stringify(plan));
  broken.days[0].meals[0][1] = 'repas-supprime';
  assert.ok(codes(P.viewPlan(ctx, broken)).includes('missing-meal'));
  assert.ok(codes(P.viewPlan(ctx, broken)).includes('empty-slot') === false, 'le créneau garde sa ligne');
  const incomplete = { ...ctx, mealIdx: new Map(ctx.meals.map((m) => [m.id, m.id === plan.days[0].meals[0][1] ? { ...m, incomplete: true } : m])) };
  assert.ok(codes(P.viewPlan(incomplete, plan)).includes('incomplete'));
  // un jour réduit à un seul repas léger ne peut pas atteindre son budget même à ×2
  const tiny = JSON.parse(JSON.stringify(plan));
  tiny.days[6].meals = tiny.days[6].meals.slice(0, 1);
  const v = P.viewPlan(ctx, tiny);
  assert.ok(codes(v).includes('kcal-gap') || v.days[6].factor === 2);
});
