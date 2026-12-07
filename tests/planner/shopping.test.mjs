import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../src/calc.js';
import * as P from '../../src/planner.js';
import { FICTIVE, FICTIVE_F, near, plannerCtx, referenceWorld } from '../helpers.mjs';
import { referencePlan } from '../reference-plan.mjs';

const PROFILES = {
  homme: FICTIVE,
  femme: FICTIVE_F,
  léger: { ...FICTIVE_F, weightKg: 52, heightCm: 160 },
  lourd: { ...FICTIVE, weightKg: 95, heightCm: 190, age: 25 },
  'dépense saisie': { sex: '', age: null, heightCm: null, weightKg: 70, weightMinKg: null, weightMaxKg: null, restingKcal: 1650 },
  'sans profil': null,
};

test('replacePlanMeal : remplace un repas en gardant son créneau, sans toucher au reste', async () => {
  const w = await referenceWorld();
  const ctx = plannerCtx(w);
  const plan = P.generateWeek(ctx, { seed: 9 });
  const [slot, id] = plan.days[1].meals[2];
  const next = P.replacePlanMeal(plan, 1, id, 'nouveau');
  assert.deepEqual(next.days[1].meals[2], [slot, 'nouveau']);
  assert.deepEqual(next.days[0], plan.days[0]);
  assert.equal(plan.days[1].meals[2][1], id, 'planning d\'origine inchangé');
  assert.equal(P.replacePlanMeal(plan, 1, 'absent', 'x'), plan);
});

test('liste de courses : aliments dédoublonnés, quantités cumulées avec la portion du jour, regroupés par type', async () => {
  const w = await referenceWorld();
  const ctx = plannerCtx(w, PROFILES.lourd);
  const plan = P.generateWeek(ctx, { seed: 14 });
  const view = P.viewPlan(ctx, plan);
  // calcul indépendant : cumul ligne par ligne
  const expected = new Map();
  for (const d of view.days) for (const it of d.items) for (const l of it.meal.lines) {
    if (!l.food) continue;
    const raw = l.qty * d.factor;
    expected.set(l.id, (expected.get(l.id) ?? 0) + (l.kind === 'food' && l.food.convertible ? C.convertQty(l.food, raw, l.food.state, 'cru') : raw));
  }
  const listed = view.shopping.groups.flatMap((g) => g.items);
  assert.equal(new Set(listed.map((e) => e.id)).size, listed.length, 'aucun doublon');
  assert.deepEqual(new Set(listed.map((e) => e.id)), new Set(expected.keys()));
  for (const e of listed) near(assert, e.qty, expected.get(e.id), 1e-6);
  // regroupement par type, dans l'ordre de config.foodTypes, aliments triés par nom
  const order = [...w.config.foodTypes, P.RECIPE_GROUP];
  const types = view.shopping.groups.map((g) => g.type);
  assert.deepEqual(types, [...types].sort((a, b) => order.indexOf(a) - order.indexOf(b)));
  for (const g of view.shopping.groups) {
    assert.ok(g.items.length > 0);
    assert.deepEqual(g.items.map((e) => e.name), [...g.items.map((e) => e.name)].sort((a, b) => a.localeCompare(b, 'fr')));
    for (const e of g.items) if (g.type !== P.RECIPE_GROUP) assert.equal(e.type, g.type);
  }
  assert.equal(view.shopping.cheat, true);
});

test('liste de courses : un aliment qui revient dans plusieurs repas est cumulé ; cru/cuit converti en cru ; ingrédients internes à part', async () => {
  const w = await referenceWorld();
  const ctx = plannerCtx(w, null);
  // Le recueil est en référence « cru » : on ajoute un aliment à référence « cuit » (comme un aliment perso) pour tester la conversion.
  const rice = w.foodIdx.get('riz-complet');
  const cooked = { ...rice, id: 'riz-cuit-test', name: 'Riz test (cuit)', state: 'cuit', weigh: 'cuit', convertible: true, per100: C.per100In(rice, 'cuit') };
  const foodOf = (fid) => (fid === cooked.id ? cooked : w.foodIdx.get(fid));
  const mk = (id, items, internal = []) => ({ ...w.meals[0], id, category: 'Dîner', cheat: null, incomplete: false, lines: [
    ...items.map(([fid, qty]) => ({ kind: 'food', id: fid, food: foodOf(fid), qty, missing: false })),
    ...internal.map(([iid, qty]) => ({ kind: 'internal', id: iid, food: { id: iid, name: w.internalIdx.get(iid).name, unit: 'g', per100: C.normPer100(w.internalIdx.get(iid).per100), convertible: false }, qty, missing: false })),
  ] });
  const days = [
    { factor: 1, items: [{ slot: 'Dîner', id: 'a', meal: mk('a', [['riz-cuit-test', 260], ['riz-complet', 100], ['kiwi', 100]]) }] },
    { factor: 1.5, items: [{ slot: 'Dîner', id: 'b', meal: mk('b', [['riz-cuit-test', 130], ['riz-complet', 50], ['kiwi', 40]], [['i-farine-t150', 100]]) }] },
  ];
  const s = P.shoppingList(ctx, days);
  const all = Object.fromEntries(s.groups.flatMap((g) => g.items).map((e) => [e.id, e]));
  near(assert, all['riz-cuit-test'].qty, (260 + 130 * 1.5) / rice.coef, 1e-9); // référence cuit : converti en cru pour les courses
  assert.equal(all['riz-cuit-test'].state, 'cru');
  near(assert, all['riz-complet'].qty, 100 + 50 * 1.5, 1e-9); // référence cru : tel quel
  assert.equal(all['riz-complet'].state, 'cru');
  near(assert, all.kiwi.qty, 100 + 40 * 1.5, 1e-9);
  assert.equal(all.kiwi.state, null);
  assert.equal(s.groups.at(-1).type, P.RECIPE_GROUP);
  assert.equal(s.groups.at(-1).items[0].id, 'i-farine-t150');
  assert.equal(s.cheat, false);
});

test('liste de courses : texte à copier (titre, types, « - quantité unité nom (cru) »), note sur le cheat meal', async () => {
  const w = await referenceWorld();
  const ctx = plannerCtx(w);
  const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed: 14 }));
  const text = P.shoppingToText(view.shopping);
  const lines = text.split('\n');
  assert.equal(lines[0], `Liste de courses de la semaine (${view.shopping.total} aliments)`);
  for (const g of view.shopping.groups) assert.ok(lines.includes(`${g.type} (${g.count})`), g.type);
  const e = view.shopping.groups[0].items[0];
  assert.ok(lines.includes(`- ${C.fmtQty(e.qty)} ${e.unit} ${e.name}${e.state ? ` (${e.state})` : ''}`));
  assert.ok(lines.every((l) => l === '' || l.startsWith('- ') || view.shopping.groups.some((g) => `${g.type} (${g.count})` === l) || l.startsWith('Liste') || l.startsWith('Le cheat meal')));
  assert.match(text, /Le cheat meal \(composition libre\) n'est pas compté\./);
  assert.equal(P.shoppingToText({ groups: [], cheat: false }, 'Courses'), 'Courses');
});

// ---------------------------------------------------------------- compteurs (lot A) : valeurs de référence
const REFERENCE_COUNTS = {
  'Légumes': 6, 'Fruits et fruits secs': 11, 'Féculents et céréales': 6, 'Légumineuses': 2, 'Viandes et poissons': 4,
  'Produits laitiers et œufs': 5, 'Matières grasses et oléagineux': 5, 'Produits sucrés et cacao': 1, 'Aliments de sport': 3,
};

test('compteurs : semaine de référence figée (profil FICTIVE) = 43 aliments, aucun ingrédient de recette, comptes par groupe', async () => {
  const w = await referenceWorld();
  const ctx = plannerCtx(w, FICTIVE);
  const view = P.viewPlan(ctx, referencePlan());
  const { shopping } = view;
  assert.equal(shopping.total, 43);
  assert.equal(shopping.recipeTotal, 0);
  assert.deepEqual(Object.fromEntries(shopping.groups.map((g) => [g.type, g.count])), REFERENCE_COUNTS);
  for (const id of ['fromage-blanc-0', 'noix', 'riz-complet']) assert.equal(P.foodUsage(view.days, id).length, 8, id);
  assert.equal(P.shoppingToText(shopping).split('\n')[0], 'Liste de courses de la semaine (43 aliments)');
});

test('compteurs : total = somme des groupes hors ingrédients de recettes, count = nombre de lignes, uses = repas de foodUsage (30 graines)', async () => {
  const w = await referenceWorld();
  for (const [name, profile] of Object.entries(PROFILES)) {
    const ctx = plannerCtx(w, profile);
    for (let seed = 1; seed <= 30; seed += 1) {
      const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed }));
      const { groups, total, recipeTotal } = view.shopping;
      for (const g of groups) assert.equal(g.count, g.items.length);
      assert.equal(total, groups.filter((g) => g.type !== P.RECIPE_GROUP).reduce((n, g) => n + g.count, 0), `${name} ${seed}`);
      assert.equal(recipeTotal, groups.find((g) => g.type === P.RECIPE_GROUP)?.count ?? 0);
      for (const e of groups.flatMap((g) => g.items)) assert.equal(e.uses, P.foodUsage(view.days, e.id).length, `${name} ${seed} ${e.id}`);
    }
  }
});

test('compteurs : ingrédients de recettes comptés à part, titre au singulier et au pluriel, semaine sans aliment inchangée', async () => {
  const w = await referenceWorld();
  const ctx = plannerCtx(w, null);
  const iid = w.internal[0].id;
  const internal = { id: iid, name: w.internalIdx.get(iid).name, unit: 'g', per100: C.normPer100(w.internalIdx.get(iid).per100), convertible: false };
  const line = (id, qty) => ({ kind: 'food', id, food: w.foodIdx.get(id), qty, missing: false });
  const mk = (id, lines) => ({ ...w.meals[0], id, cheat: null, incomplete: false, lines });
  const one = P.shoppingList(ctx, [{ label: 'Lundi', factor: 1, items: [{ slot: 'Dîner', id: 'a', meal: mk('a', [line('kiwi', 100)]) }] }]);
  assert.deepEqual([one.total, one.recipeTotal, one.groups[0].count], [1, 0, 1]);
  assert.equal(P.shoppingToText(one).split('\n')[0], 'Liste de courses de la semaine (1 aliment)');
  assert.equal(P.shoppingToText(one).split('\n')[2], `${one.groups[0].type} (1)`);
  const both = P.shoppingList(ctx, [{ label: 'Lundi', factor: 1, items: [{ slot: 'Dîner', id: 'a', meal: mk('a', [line('kiwi', 100), line('riz-complet', 50), { kind: 'internal', id: iid, food: internal, qty: 30, missing: false }]) }] }]);
  assert.deepEqual([both.total, both.recipeTotal], [2, 1]);
  assert.equal(P.shoppingToText(both).split('\n')[0], 'Liste de courses de la semaine (2 aliments + 1 ingrédient de recettes)');
  assert.ok(P.shoppingToText(both).split('\n').includes('Ingrédients de recettes (1)'));
  const many = P.shoppingCountLabel({ total: 43, recipeTotal: 3 });
  assert.equal(many, '43 aliments + 3 ingrédients de recettes');
  const empty = P.shoppingList(ctx, []);
  assert.deepEqual([empty.total, empty.recipeTotal, empty.groups.length], [0, 0, 0]);
  assert.equal(P.shoppingToText(empty), 'Liste de courses de la semaine');
});

test('texte copié : les lignes d\'aliment sont celles d\'avant (« - quantité unité nom (état)(hors saison) »)', async () => {
  const w = await referenceWorld();
  const ctx = plannerCtx(w);
  const view = P.viewPlan(ctx, P.generateWeek(ctx, { seed: 14 }));
  const lines = P.shoppingToText(view.shopping).split('\n').filter((l) => l.startsWith('- '));
  const expected = view.shopping.groups.flatMap((g) => g.items).map((e) => `- ${C.fmtQty(e.qty)} ${e.unit} ${e.name}${e.state ? ` (${e.state})` : ''}${e.outOfSeason ? ' (hors saison)' : ''}`);
  assert.deepEqual(lines, expected);
});

test('shopQty : crue pour un aliment convertible, telle quelle sinon, à la portion du jour', async () => {
  const w = await referenceWorld();
  const rice = w.foodIdx.get('riz-complet');
  const cooked = { ...rice, id: 'riz-cuit-test', state: 'cuit', weigh: 'cuit', convertible: true, per100: C.per100In(rice, 'cuit') };
  const q = P.shopQty({ kind: 'food', id: cooked.id, food: cooked, qty: 260 }, 1.5);
  near(assert, q.qty, (260 * 1.5) / rice.coef, 1e-9);
  assert.equal(q.state, 'cru');
  const kiwi = w.foodIdx.get('kiwi');
  assert.deepEqual(P.shopQty({ kind: 'food', id: 'kiwi', food: kiwi, qty: 40 }, 1.5), { qty: 60, state: null });
});
