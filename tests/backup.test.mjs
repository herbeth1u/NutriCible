import test from 'node:test';
import assert from 'node:assert/strict';
import { APP, FORMAT, MIGRATIONS, RAW_REFERENCE, STORED_KEYS, backupFileName, emptyUser, mergeBackup, migrate, migrateLocal, parseBackup, sanitizeUser, serialize } from '../src/backup.js';
import { FICTIVE } from './helpers.mjs';

const food = (id, name, kcal = 100) => ({ id, name, type: 'Autres', state: 'tel quel', unit: 'g', per100: { kcal, protein: 5, carbs: 10, fat: 2, fiber: 1 }, estimated: false });
const meal = (id, name, items = [['banane', 100]]) => ({ id, name, category: 'Collation', contexts: ['Jour de repos'], tags: [], time: 5, notes: '', prep: 'p', variant: 'v', items, internal: [] });
const user = (o = {}) => ({ ...emptyUser(), ...o });

test('sauvegarde : aller-retour sans perte (profil fictif, repas et aliments perso, modifications)', () => {
  const u = user({
    profile: { ...FICTIVE },
    foods: [food('perso-f1', 'Mon aliment')],
    meals: [meal('perso-m1', 'Mon repas', [['perso-f1', 50], ['banane', 100]])],
    foodEdits: { banane: { per100: { kcal: 100, protein: 1, carbs: 22, fat: 0.2, fiber: 2 }, note: 'modifié' } },
    deletedFoods: ['kiwi'],
    replacements: { 'col-fb-noix-miel': { noix: 'amandes' } },
  });
  const r = parseBackup(serialize(u, new Date('2026-11-20T10:00:00Z')));
  assert.equal(r.ok, true);
  assert.deepEqual(r.data, u);
  assert.equal(r.exportedAt, '2026-11-20T10:00:00.000Z');
});

test('sauvegarde : un aliment perso ⇄ à l\'état de référence « surgelé » garde coef et pesée', () => {
  const frozen = { ...food('perso-surgele', 'Mon surgelé'), state: 'surgelé', coef: 0.8, weigh: 'cru' };
  const noWeigh = { ...food('perso-surgele-2', 'Mon surgelé 2'), state: 'surgelé', coef: 0.75 };
  const u = user({ foods: [frozen, noWeigh] });
  const r = parseBackup(serialize(u, new Date('2026-11-27T10:00:00Z')));
  assert.equal(r.ok, true);
  assert.deepEqual(r.data.foods[0], frozen);
  assert.equal(r.data.foods[1].coef, 0.75);
  assert.equal(r.data.foods[1].weigh, 'cru', 'pesée par défaut : le côté cru de l\'état surgelé');
  assert.equal(FORMAT, 6, 'format courant');
});

test('sauvegarde : le fichier est identifié et nommé avec la date', () => {
  const f = JSON.parse(serialize(emptyUser()));
  assert.equal(f.app, APP);
  assert.equal(f.format, FORMAT);
  assert.equal(backupFileName(new Date(2026, 10, 5)), 'nutricible-sauvegarde-2026-11-05.json');
});

test('restauration : fichiers invalides refusés avec un message clair', () => {
  assert.match(parseBackup('pas du json').error, /JSON valide/);
  assert.match(parseBackup('{"app":"Autre","format":1,"data":{}}').error, /pas une sauvegarde NutriCible/);
  assert.match(parseBackup('[]').error, /pas une sauvegarde NutriCible/);
  assert.match(parseBackup(JSON.stringify({ app: APP, format: FORMAT + 1, data: {} })).error, /version plus récente/);
});

test('restauration : nettoyage des types et des clés inconnues', () => {
  const dirty = {
    profile: { sex: 'X', age: '30', heightCm: 180, weightKg: -1, pirate: true },
    meals: [meal('m', 'Ok'), { id: 'x' }, null, { ...meal('m2', 'Avec items'), items: [['banane', 'beaucoup'], ['kiwi', 50], [3, 4]] }],
    foods: [food('f', 'Ok'), { id: 'z' }, { ...food('f2', 'Neg'), per100: { kcal: -5, protein: 'a' } }],
    foodEdits: { banane: { name: 'B', hack: 1, per100: { kcal: 5 } }, kiwi: 'non' },
    deletedFoods: ['a', 3, null],
    replacements: { m: { a: 'b', c: 3 }, n: 'non' },
  };
  const u = sanitizeUser(dirty);
  assert.equal(u.profile.sex, '');
  assert.equal(u.profile.age, null);
  assert.equal(u.profile.heightCm, 180);
  assert.ok(!('pirate' in u.profile));
  assert.deepEqual(u.meals.map((m) => m.id), ['m', 'm2']);
  assert.deepEqual(u.meals[1].items, [['kiwi', 50]]);
  assert.deepEqual(u.foods.map((f) => f.id), ['f', 'f2']);
  assert.deepEqual(u.foods[1].per100, { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 });
  assert.deepEqual(Object.keys(u.foodEdits), ['banane']);
  assert.ok(!('hack' in u.foodEdits.banane));
  assert.deepEqual(u.deletedFoods, ['a']);
  assert.deepEqual(u.replacements, { m: { a: 'b' } });
  assert.deepEqual(sanitizeUser('n\'importe quoi'), emptyUser());
});

test('migrations : un ancien format (0) est amené au format courant', () => {
  const old = { app: APP, data: { profile: {}, meals: [], foods: [] } };
  const data = migrate(old);
  assert.deepEqual(data.replacements, {});
  const r = parseBackup(JSON.stringify(old));
  assert.equal(r.ok, true);
  assert.deepEqual(r.data, emptyUser());
});

test('fusion : tout remplacer', () => {
  const cur = user({ meals: [meal('a', 'A')] });
  const inc = user({ meals: [meal('b', 'B')] });
  const { user: out } = mergeBackup(cur, inc, 'replace-all');
  assert.deepEqual(out.meals.map((m) => m.id), ['b']);
});

test('fusion : conflits de nom — garder l\'existant, remplacer, ou renommer', () => {
  const cur = user({ meals: [meal('a', 'Mon repas', [['kiwi', 10]])], foods: [food('f1', 'Mon aliment', 100)] });
  const inc = user({ meals: [meal('b', 'mon REPAS', [['banane', 99]]), meal('c', 'Nouveau')], foods: [food('f9', 'Mon aliment', 200), food('f8', 'Autre', 50)] });

  const keep = mergeBackup(cur, inc, 'keep');
  assert.deepEqual(keep.user.meals.map((m) => m.name), ['Mon repas', 'Nouveau']);
  assert.deepEqual(keep.user.meals[0].items, [['kiwi', 10]]);
  assert.equal(keep.user.foods.find((f) => f.id === 'f1').per100.kcal, 100);
  assert.equal(keep.report.skippedMeals, 1);
  assert.equal(keep.report.addedMeals, 1);
  assert.equal(keep.report.skippedFoods, 1);

  const rep = mergeBackup(cur, inc, 'replace');
  assert.equal(rep.user.meals.length, 2);
  assert.deepEqual(rep.user.meals.find((m) => m.id === 'a').items, [['banane', 99]]);
  assert.equal(rep.user.foods.find((f) => f.id === 'f1').per100.kcal, 200);
  assert.equal(rep.report.replacedMeals, 1);

  const ren = mergeBackup(cur, inc, 'rename');
  assert.equal(ren.user.meals.length, 3);
  assert.ok(ren.user.meals.some((m) => m.name === 'mon REPAS (importé)'));
  assert.equal(new Set(ren.user.meals.map((m) => m.id)).size, 3);
  assert.equal(ren.user.foods.length, 3);
  assert.equal(ren.report.renamedMeals, 1);
  assert.equal(ren.report.renamedFoods, 1);
});

test('fusion : les repas importés suivent les aliments perso renommés ou fusionnés', () => {
  const cur = user({ foods: [food('f1', 'Mon aliment')] });
  const inc = user({ foods: [food('f9', 'Mon aliment')], meals: [meal('m', 'Repas', [['f9', 40]])] });
  assert.deepEqual(mergeBackup(cur, inc, 'keep').user.meals[0].items, [['f1', 40]]);
  const ren = mergeBackup(cur, inc, 'rename').user;
  const copy = ren.foods.find((f) => f.name === 'Mon aliment (importé)');
  assert.deepEqual(ren.meals[0].items, [[copy.id, 40]]);
});

test('fusion : un nom déjà pris par le recueil force le renommage', () => {
  const cur = user();
  const inc = user({ foods: [food('f', 'Banane')], meals: [meal('m', 'Porridge copieux banane chia et noix')] });
  const reserved = { foods: new Set(['banane']), meals: new Set(['porridge copieux banane chia et noix']) };
  const { user: out, report } = mergeBackup(cur, inc, 'keep', reserved);
  assert.equal(out.foods[0].name, 'Banane (importé)');
  assert.equal(out.meals[0].name, 'Porridge copieux banane chia et noix (importé)');
  assert.equal(report.renamedFoods, 1);
});

test('fusion : modifications, suppressions, remplacements et profil', () => {
  const cur = user({ profile: { ...FICTIVE, age: 31 }, foodEdits: { banane: { note: 'a' } }, deletedFoods: ['kiwi'], replacements: { m1: { a: 'b' } } });
  const inc = user({ profile: { ...FICTIVE, age: 40, weightMinKg: 70 }, foodEdits: { banane: { note: 'b' }, dattes: { note: 'c' } }, deletedFoods: ['kiwi', 'melon'], replacements: { m1: { a: 'z', c: 'd' } } });
  const keep = mergeBackup(cur, inc, 'keep').user;
  assert.equal(keep.foodEdits.banane.note, 'a');
  assert.equal(keep.foodEdits.dattes.note, 'c');
  assert.deepEqual(keep.deletedFoods.sort(), ['kiwi', 'melon']);
  assert.deepEqual(keep.replacements.m1, { a: 'b', c: 'd' });
  assert.equal(keep.profile.age, 31);
  assert.equal(keep.profile.weightMinKg, 70, 'les champs vides sont complétés');
  const rep = mergeBackup(cur, inc, 'replace').user;
  assert.equal(rep.foodEdits.banane.note, 'b');
  assert.deepEqual(rep.replacements.m1, { a: 'z', c: 'd' });
  assert.equal(rep.profile.age, 40);
});

test('fusion : ne modifie pas les objets passés en paramètre', () => {
  const cur = user({ meals: [meal('a', 'A')] });
  const inc = user({ meals: [meal('b', 'A')] });
  const snapshot = JSON.stringify([cur, inc]);
  mergeBackup(cur, inc, 'replace');
  mergeBackup(cur, inc, 'rename');
  assert.equal(JSON.stringify([cur, inc]), snapshot);
});

// ------------------------------------------------------------------ format 2 : « Ma journée » et planning de la semaine
const day = (items = [{ meal: 'col-fb-noix-miel', base: 1 }, { meal: 'perso-m1', base: 0.75, own: 1.5 }], o = {}) => ({ dayType: 'courte', global: 1.15, items, ...o });
const WEEK = ['j-repos', 'j-courte', 'j-moyenne', 'j-longue', 'j-dimanche', 'j-veille-longue', 'j-cheat'];
/** Planning tel qu'une version antérieure l'enregistrait (sans `month`). */
const plan = (o = {}) => ({ v: 1, seed: 42, adjust: 1, days: [{ label: 'Lundi', dayType: 'courte', seed: 7, adjust: 1, meals: [['Dîner', 'perso-m1'], ['Déjeuner', 'dej-pois-casses-poulet']], removed: [] }, { label: 'Mardi', dayType: 'cheat', seed: 8, adjust: 1, meals: [['Repas plaisir', 'pla-cheat-buffet']], removed: [] }], ...o });

/** Le même planning relu par la version actuelle : `month` est ajouté (null), dans l'ordre des clés de `sanitizePlan`. */
const current = (p) => ({ v: p.v, seed: p.seed, month: p.month ?? null, adjust: p.adjust, days: p.days });

test('format courant : le fichier contient « Ma journée », le planning et la semaine type', () => {
  assert.equal(FORMAT, 6);
  const f = JSON.parse(serialize(user({ day: day(), plan: plan(), week: WEEK })));
  assert.equal(f.format, 6);
  assert.deepEqual(f.data.day, day());
  assert.deepEqual(f.data.plan, plan());
  assert.deepEqual(f.data.week, WEEK);
});

test('format 2 : aller-retour sans perte de « Ma journée » (facteurs propres compris) et du planning (graines comprises)', () => {
  const u = user({ profile: { ...FICTIVE }, meals: [meal('perso-m1', 'Mon repas')], day: day(), plan: current(plan()) });
  const r = parseBackup(serialize(u));
  assert.equal(r.ok, true);
  assert.deepEqual(r.data, u);
  assert.equal(r.data.plan.seed, 42);
  assert.equal(r.data.plan.days[0].seed, 7);
  assert.equal(r.data.day.items[1].own, 1.5);
});

test('format 2 : une sauvegarde de format 1 est migrée (pas de « Ma journée » ni de planning, rien d\'autre ne change)', () => {
  const v1 = { app: APP, format: 1, exportedAt: '2026-11-20T10:00:00.000Z', data: { profile: { ...FICTIVE }, meals: [meal('m', 'Ok')], foods: [], foodEdits: {}, deletedFoods: ['kiwi'], replacements: { a: { b: 'c' } } } };
  const r = parseBackup(JSON.stringify(v1));
  assert.equal(r.ok, true);
  assert.equal(r.data.day, null);
  assert.equal(r.data.plan, null);
  assert.deepEqual(r.data.meals.map((m) => m.id), ['m']);
  assert.deepEqual(r.data.replacements, { a: { b: 'c' } });
  assert.equal(r.data.profile.age, FICTIVE.age);
  assert.deepEqual(migrate(v1).day, null);
  assert.deepEqual(migrate({ app: APP, format: 0, data: {} }).plan, null, 'la migration enchaîne 0 → 1 → 2');
  assert.equal(r.data.week, null, '… et 2 → 3');
});

test('format 2 : relecture sûre de « Ma journée » et du planning (valeurs invalides écartées)', () => {
  const u = sanitizeUser({ day: { dayType: 'repos', global: 9, items: [{ meal: 'a', base: 1 }, { meal: 'b', base: -1 }, null, { meal: 3 }] }, plan: { seed: 'x', days: [{ label: 'Lundi', dayType: 'courte', meals: [['Dîner', 'a'], 3] }] } });
  assert.deepEqual(u.day, { dayType: 'repos', global: 2, items: [{ meal: 'a', base: 1 }] });
  assert.deepEqual(u.plan, { v: 1, seed: 0, month: null, adjust: 1, days: [{ label: 'Lundi', dayType: 'courte', seed: 0, adjust: 1, meals: [['Dîner', 'a']], removed: [] }] });
  assert.equal(sanitizeUser({ day: 'non', plan: { days: 'non' } }).day, null);
  assert.equal(sanitizeUser({ day: 'non', plan: { days: 'non' } }).plan, null);
  assert.equal(sanitizeUser({ plan: { days: [{ label: 'Lundi', dayType: '' }] } }).plan, null);
});

test('fusion format 2 : tout remplacer reprend « Ma journée » et le planning ; null ne remplace rien', () => {
  const cur = user({ day: day([{ meal: 'a', base: 1 }]), plan: plan({ seed: 1 }) });
  const full = mergeBackup(cur, user({ day: day([{ meal: 'b', base: 1 }]), plan: plan({ seed: 2 }) }), 'replace-all').user;
  assert.deepEqual(full.day.items, [{ meal: 'b', base: 1 }]);
  assert.equal(full.plan.seed, 2);
  const none = mergeBackup(cur, user(), 'replace').user;
  assert.deepEqual(none.day, cur.day, 'sauvegarde sans « Ma journée » : la journée actuelle reste');
  assert.equal(none.plan.seed, 1);
});

test('fusion format 2 : « garder l\'existant » ne remplace ni une journée remplie ni un planning ; « remplacer » le fait', () => {
  const cur = user({ day: day([{ meal: 'a', base: 1 }]), plan: plan({ seed: 1 }) });
  const inc = user({ day: day([{ meal: 'b', base: 1 }]), plan: plan({ seed: 2 }) });
  const keep = mergeBackup(cur, inc, 'keep').user;
  assert.deepEqual(keep.day.items, [{ meal: 'a', base: 1 }]);
  assert.equal(keep.plan.seed, 1);
  const rep = mergeBackup(cur, inc, 'replace').user;
  assert.deepEqual(rep.day.items, [{ meal: 'b', base: 1 }]);
  assert.equal(rep.plan.seed, 2);
  const empty = user({ day: day([]) });
  const fill = mergeBackup(empty, inc, 'keep').user;
  assert.deepEqual(fill.day.items, [{ meal: 'b', base: 1 }], 'une journée vide est remplie');
  assert.equal(fill.plan.seed, 2, 'pas de planning : on prend celui de la sauvegarde');
});

test('fusion format 2 : « Ma journée » et le planning suivent les repas perso renommés ou fusionnés', () => {
  const cur = user({ meals: [meal('m1', 'Mon repas')] });
  const inc = user({ meals: [meal('m9', 'Mon repas')], day: day([{ meal: 'm9', base: 1 }, { meal: 'col-fb-noix-miel', base: 1 }]), plan: plan({ days: [{ label: 'Lundi', dayType: 'repos', seed: 1, meals: [['Dîner', 'm9']] }] }) });
  const ren = mergeBackup(cur, inc, 'rename').user;
  const copy = ren.meals.find((m) => m.name === 'Mon repas (importé)');
  assert.deepEqual(ren.day.items.map((it) => it.meal), [copy.id, 'col-fb-noix-miel']);
  assert.deepEqual(ren.plan.days[0].meals, [['Dîner', copy.id]]);
  const keep = mergeBackup(cur, inc, 'keep').user;
  assert.deepEqual(keep.day.items.map((it) => it.meal), ['m1', 'col-fb-noix-miel'], 'fusionné avec le repas existant');
  assert.deepEqual(keep.plan.days[0].meals, [['Dîner', 'm1']]);
});

// ------------------------------------------------------------------ format 3 : semaine type modifiable
test('format 3 : une sauvegarde de format 2 est migrée (semaine type d\'origine = null, rien d\'autre ne change)', () => {
  const v2 = { app: APP, format: 2, exportedAt: '2026-11-20T10:00:00.000Z', data: { profile: { ...FICTIVE }, meals: [meal('m', 'Ok')], foods: [], foodEdits: {}, deletedFoods: [], replacements: {}, day: day(), plan: plan() } };
  assert.equal(migrate(v2).week, null);
  const r = parseBackup(JSON.stringify(v2));
  assert.equal(r.ok, true);
  assert.equal(r.data.week, null);
  assert.deepEqual(r.data.day, day());
  assert.deepEqual(r.data.plan, current(plan()));
  assert.deepEqual(r.data.meals.map((m) => m.id), ['m']);
  assert.deepEqual(MIGRATIONS[2]({ week: WEEK }).week, WEEK, 'une semaine déjà présente est gardée');
  assert.equal(migrate({ app: APP, format: 0, data: {} }).week, null);
});

test('format 3 : aller-retour sans perte de la semaine type, avec ou sans personnalisation', () => {
  for (const week of [WEEK, null]) {
    const u = user({ profile: { ...FICTIVE }, week });
    const r = parseBackup(serialize(u));
    assert.equal(r.ok, true);
    assert.deepEqual(r.data, u);
    assert.deepEqual(r.data.week, week);
  }
  assert.equal(emptyUser().week, null);
});

test('format 3 : relecture sûre de la semaine type (7 chaînes, sinon null)', () => {
  assert.deepEqual(sanitizeUser({ week: WEEK }).week, WEEK);
  assert.notEqual(sanitizeUser({ week: WEEK }).week, WEEK, 'copie, pas la même liste');
  for (const bad of [undefined, null, 'j-repos', {}, WEEK.slice(0, 6), [...WEEK, 'j-repos'], [...WEEK.slice(0, 6), 3], [...WEEK.slice(0, 6), null]]) {
    assert.equal(sanitizeUser({ week: bad }).week, null, JSON.stringify(bad));
  }
});

test('fusion format 3 : tout remplacer reprend la semaine type de la sauvegarde (null = semaine d\'origine)', () => {
  const cur = user({ week: WEEK });
  const other = [...WEEK].reverse();
  assert.deepEqual(mergeBackup(cur, user({ week: other }), 'replace-all').user.week, other);
  assert.equal(mergeBackup(cur, user(), 'replace-all').user.week, null);
});

test('fusion format 3 : « garder l\'existant » ne remplace qu\'une semaine d\'origine ; « remplacer » et « renommer » prennent l\'importée ; null ne remplace rien', () => {
  const mine = [...WEEK].reverse();
  const inc = user({ week: WEEK });
  assert.deepEqual(mergeBackup(user({ week: mine }), inc, 'keep').user.week, mine, 'personnalisée : gardée');
  assert.deepEqual(mergeBackup(user(), inc, 'keep').user.week, WEEK, 'semaine d\'origine : l\'importée prend la place');
  for (const strategy of ['replace', 'rename']) assert.deepEqual(mergeBackup(user({ week: mine }), inc, strategy).user.week, WEEK, strategy);
  for (const strategy of ['keep', 'replace', 'rename']) assert.deepEqual(mergeBackup(user({ week: mine }), user(), strategy).user.week, mine, `${strategy} : sauvegarde sans semaine type`);
  const cur = user({ week: mine });
  mergeBackup(cur, inc, 'replace');
  assert.deepEqual(cur.week, mine, 'l\'existant n\'est pas modifié');
});

// ------------------------------------------------------------------ planning ajusté, avec des repas retirés (lot D)
/** Planning ajusté (semaine ×0,9, jour ×1,2) dont un repas perso est retiré le lundi. */
const adjustedPlan = () => plan({
  adjust: 0.9,
  days: [
    { label: 'Lundi', dayType: 'courte', seed: 7, adjust: 1.2, meals: [['Déjeuner', 'dej-pois-casses-poulet']], removed: [['Dîner', 'perso-m1']] },
    { label: 'Mardi', dayType: 'cheat', seed: 8, adjust: 1, meals: [], removed: [['Repas plaisir', 'pla-cheat-buffet']] },
  ],
});

test('lot D : un planning sans « adjust » ni « removed » (ancienne forme) se relit à ×1 et sans repas retiré', () => {
  const old = { v: 1, seed: 5, days: [{ label: 'Lundi', dayType: 'courte', seed: 7, meals: [['Dîner', 'a']] }] };
  assert.deepEqual(sanitizeUser({ plan: old }).plan, { v: 1, seed: 5, month: null, adjust: 1, days: [{ label: 'Lundi', dayType: 'courte', seed: 7, adjust: 1, meals: [['Dîner', 'a']], removed: [] }] });
  const r = parseBackup(JSON.stringify({ app: APP, format: 2, data: { profile: { ...FICTIVE }, meals: [], foods: [], foodEdits: {}, deletedFoods: [], replacements: {}, day: null, plan: old } }));
  assert.equal(r.ok, true);
  assert.equal(r.data.plan.adjust, 1);
  assert.deepEqual(r.data.plan.days[0].removed, []);
});

test('lot D : aller-retour sans perte d\'un planning ajusté avec des repas retirés (sauvegarde puis restauration)', () => {
  const u = user({ profile: { ...FICTIVE }, meals: [meal('perso-m1', 'Mon repas')], plan: adjustedPlan() });
  const r = parseBackup(serialize(u));
  assert.equal(r.ok, true);
  assert.deepEqual(r.data.plan, current(adjustedPlan()));
  assert.deepEqual(mergeBackup(user(), r.data, 'replace-all').user.plan, current(adjustedPlan()));
  assert.deepEqual(mergeBackup(user({ meals: [meal('perso-m1', 'Mon repas')] }), r.data, 'keep').user.plan, current(adjustedPlan()), 'pas de planning : celui de la sauvegarde');
});

test('lot D : la fusion remappe aussi les repas retirés (repas perso renommés ou fusionnés à l\'import)', () => {
  const cur = user({ meals: [meal('m1', 'Mon repas')] });
  const inc = user({ meals: [meal('m9', 'Mon repas')], plan: plan({ adjust: 1.1, days: [{ label: 'Lundi', dayType: 'repos', seed: 1, adjust: 0.8, meals: [['Déjeuner', 'dej-pois-casses-poulet']], removed: [['Dîner', 'm9']] }] }) });
  const ren = mergeBackup(cur, inc, 'rename').user;
  const copy = ren.meals.find((m) => m.name === 'Mon repas (importé)');
  assert.deepEqual(ren.plan.days[0].removed, [['Dîner', copy.id]]);
  assert.equal(ren.plan.adjust, 1.1);
  assert.equal(ren.plan.days[0].adjust, 0.8);
  const keep = mergeBackup(user({ meals: [meal('m1', 'Mon repas')], plan: plan() }), inc, 'replace').user;
  assert.deepEqual(keep.plan.days[0].removed, [['Dîner', 'm1']], 'fusionné avec le repas existant');
  const kept = mergeBackup(cur, inc, 'keep').user;
  assert.deepEqual(kept.plan.days[0].removed, [['Dîner', 'm1']]);
  assert.deepEqual(inc.plan.days[0].removed, [['Dîner', 'm9']], 'la sauvegarde importée n\'est pas modifiée');
});

test('lot D : « removed » invalide ou absent d\'un planning de sauvegarde est écarté', () => {
  const p = sanitizeUser({ plan: { days: [{ label: 'Lundi', dayType: 'courte', meals: [], removed: [['Dîner', 'a'], ['Dîner'], 3, null, [1, 'b']] }, { label: 'Mardi', dayType: 'repos', meals: [], removed: 'non' }] } }).plan;
  assert.deepEqual(p.days[0].removed, [['Dîner', 'a']]);
  assert.deepEqual(p.days[1].removed, []);
});

// ------------------------------------------------------------------ format 4 : retouches de quantités
const tweakedPlan = () => plan({ days: [{ label: 'Lundi', dayType: 'courte', seed: 7, adjust: 1, meals: [['Dîner', 'perso-m1'], ['Déjeuner', 'dej-pois-casses-poulet']], removed: [['Collation', 'col-fb-noix-miel']], tweaks: [['Dîner', 'perso-m1', 0, 'perso-f1', 120.5], ['Collation', 'col-fb-noix-miel', 1, 'noix', 15]] }] });
const tweakedDay = () => day([{ meal: 'col-fb-noix-miel', base: 1, tweaks: [[0, 'fromage-blanc-0', 170]] }, { meal: 'perso-m1', base: 0.75, own: 1.5 }]);

test('format 4 : une migration 3 → 4 explicite existe (aucune retouche dans un fichier de format 3)', () => {
  assert.ok(FORMAT >= 4);
  assert.equal(typeof MIGRATIONS[3], 'function');
  const d = { profile: { ...FICTIVE }, day: day(), plan: plan() };
  assert.deepEqual(MIGRATIONS[3](d), d);
});

test('format 4 : un fichier de format 3 (planning et journée) s\'importe sans retouche et donne les mêmes données qu\'avant', () => {
  const v3 = { app: APP, format: 3, exportedAt: '2026-11-27T10:00:00.000Z', data: { profile: { ...FICTIVE }, meals: [meal('m', 'Ok')], foods: [], foodEdits: {}, deletedFoods: [], replacements: {}, day: day(), plan: plan(), week: WEEK } };
  const r = parseBackup(JSON.stringify(v3));
  assert.equal(r.ok, true);
  assert.deepEqual(r.data.plan, current(plan()));
  assert.deepEqual(r.data.day, day());
  assert.ok(r.data.plan.days.every((d) => !('tweaks' in d)));
  assert.ok(r.data.day.items.every((it) => !('tweaks' in it)));
  assert.equal(JSON.stringify(r.data.plan), JSON.stringify(current(plan())), 'octet pour octet (seule la clé month: null est ajoutée)');
  assert.deepEqual(migrate(v3).plan, v3.data.plan);
});

test('format 4 : aller-retour sans perte des retouches du planning et de « Ma journée »', () => {
  const u = user({ meals: [meal('perso-m1', 'Mon repas')], day: tweakedDay(), plan: tweakedPlan() });
  const r = parseBackup(serialize(u, new Date('2026-11-28T10:00:00Z')));
  assert.equal(r.ok, true);
  assert.deepEqual(r.data.plan, current(tweakedPlan()));
  assert.deepEqual(r.data.day, tweakedDay());
  assert.deepEqual(r.data.plan.days[0].tweaks[0], ['Dîner', 'perso-m1', 0, 'perso-f1', 120.5]);
});

test('format 4 : un fichier de format supérieur est refusé, retouches mal formées écartées à la lecture', () => {
  assert.match(parseBackup(JSON.stringify({ app: APP, format: FORMAT + 1, data: {} })).error, /version plus récente/);
  const dirty = tweakedPlan();
  dirty.days[0].tweaks.push(['Dîner', 'perso-m1', 0, 'x', 5], ['Dîner', 'perso-m1', -1, 'x', 5], 'x', ['Dîner', 'repas-absent', 0, 'x', 5]);
  const r = parseBackup(JSON.stringify({ app: APP, format: FORMAT, data: { ...emptyUser(), day: { ...tweakedDay(), items: [{ meal: 'a', base: 1, tweaks: [[0, 'x', 5], [0, 'x', 6], [-1, 'x', 5], [1, '', 5], [2, 'y', 'z'], [3, 'y', 20000]] }] }, plan: dirty } }));
  assert.deepEqual(r.data.plan.days[0].tweaks, tweakedPlan().days[0].tweaks, 'doublon de ligne, ligne négative et repas absent écartés');
  assert.deepEqual(r.data.day.items[0].tweaks, [[0, 'x', 5]]);
});

test('fusion format 4 : mealId et foodId des retouches suivent les renommages (planning et « Ma journée »)', () => {
  const cur = user({ meals: [meal('m1', 'Mon repas')], foods: [food('f1', 'Mon aliment')] });
  const inc = user({
    foods: [food('f9', 'Mon aliment')], meals: [meal('m9', 'Mon repas', [['f9', 100]])],
    day: day([{ meal: 'm9', base: 1, tweaks: [[0, 'f9', 120]] }, { meal: 'col-fb-noix-miel', base: 1 }]),
    plan: plan({ days: [{ label: 'Lundi', dayType: 'repos', seed: 1, adjust: 1, meals: [['Dîner', 'm9'], ['Déjeuner', 'dej-x']], removed: [], tweaks: [['Dîner', 'm9', 0, 'f9', 120]] }, { label: 'Mardi', dayType: 'repos', seed: 2, adjust: 1, meals: [['Dîner', 'dej-y']], removed: [] }] }),
  });
  const ren = mergeBackup(cur, inc, 'rename').user;
  const mealCopy = ren.meals.find((m) => m.name === 'Mon repas (importé)');
  const foodCopy = ren.foods.find((f) => f.name === 'Mon aliment (importé)');
  assert.ok(mealCopy && foodCopy);
  assert.deepEqual(ren.plan.days[0].tweaks, [['Dîner', mealCopy.id, 0, foodCopy.id, 120]]);
  assert.deepEqual(ren.day.items[0].tweaks, [[0, foodCopy.id, 120]]);
  assert.ok(!('tweaks' in ren.plan.days[1]), 'pas de clé tweaks ajoutée à un jour qui n\'en avait pas');
  assert.ok(!('tweaks' in ren.day.items[1]), 'ni à un item');
  assert.deepEqual(inc.plan.days[0].tweaks, [['Dîner', 'm9', 0, 'f9', 120]], 'la sauvegarde importée n\'est pas modifiée');
  const all = mergeBackup(cur, inc, 'replace-all').user;
  assert.deepEqual(all.plan.days[0].tweaks, inc.plan.days[0].tweaks);
});

test('fusion format 4 : « garder l\'existant » rabat le repas importé sur l\'existant ; la retouche est conservée dans les données mais ignorée à la lecture', async () => {
  const { usableTweaks, tweakLimits } = await import('../src/tweaks.js');
  const cur = user({ meals: [meal('m1', 'Mon repas', [['banane', 100]])] });
  const inc = user({ meals: [meal('m9', 'Mon repas', [['kiwi', 100]])], plan: plan({ days: [{ label: 'Lundi', dayType: 'repos', seed: 1, adjust: 1, meals: [['Dîner', 'm9']], removed: [], tweaks: [['Dîner', 'm9', 0, 'kiwi', 120]] }] }) });
  const keep = mergeBackup(cur, inc, 'keep').user;
  assert.deepEqual(keep.plan.days[0].meals, [['Dîner', 'm1']]);
  assert.deepEqual(keep.plan.days[0].tweaks, [['Dîner', 'm1', 0, 'kiwi', 120]], 'conservée dans les données');
  const existing = { cheat: null, incomplete: false, lines: [{ kind: 'food', id: 'banane', qty: 100, missing: false, food: { name: 'Banane' } }] };
  const limits = { bounds: { min: 0.5, max: 2 }, major: { min: 0.7, max: 1.3 } };
  assert.deepEqual(usableTweaks(existing, [[0, 'kiwi', 120]], limits), [], 'ignorée à la lecture : la ligne n\'est plus le même aliment');
  assert.equal(typeof tweakLimits, 'function');
});

// ------------------------------------------------------------------ format 5 : référence « cru » du recueil
// Les aliments ⇄ du recueil qui étaient en référence « cuit » passent en « cru » : les quantités (repas perso, retouches) et les valeurs pour 100 g modifiées
// par l'utilisateur sont converties une fois, sans changer les macros d'une portion.
const near2 = (a, b, eps = 0.011) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

test('format 5 : RAW_REFERENCE couvre les aliments passés en cru, avec les coefficients du recueil', async () => {
  const { readFile } = await import('node:fs/promises');
  const foods = JSON.parse(await readFile(new URL('../data/foods.json', import.meta.url), 'utf8')).foods;
  for (const [id, coef] of Object.entries(RAW_REFERENCE)) {
    const f = foods.find((x) => x.id === id);
    assert.ok(f, `${id} existe`);
    assert.equal(f.coef, coef, `${id} : même coefficient que data/foods.json`);
    assert.equal(f.state, 'cru', `${id} : référence cru dans le recueil`);
    assert.equal(f.weigh, 'cuit', `${id} : pesée habituelle cuite`);
  }
  // aucun aliment ⇄ du recueil n'est resté en référence cuit
  assert.deepEqual(foods.filter((f) => f.state === 'cuit' && f.coef).map((f) => f.id), []);
});

test('format 5 : migration 4 → 5 des repas perso, des valeurs modifiées et des retouches (cuit → cru)', () => {
  const v4 = {
    app: APP, format: 4, exportedAt: '2026-11-28T10:00:00.000Z',
    data: {
      profile: { ...FICTIVE },
      meals: [meal('perso-m1', 'Mon repas', [['pates-completes', 240], ['courgette', 170], ['filet-poulet', 120], ['perso-f1', 50]])],
      foods: [], deletedFoods: [], replacements: {},
      foodEdits: { 'riz-complet': { per100: { kcal: 130, protein: 3, carbs: 27, fat: 1, fiber: 2 } }, 'filet-poulet': { per100: { kcal: 110, protein: 22, carbs: 0, fat: 2, fiber: 0 } }, 'oignon': { note: 'x' } },
      day: day([{ meal: 'perso-m1', base: 1, tweaks: [[0, 'pates-completes', 288], [2, 'filet-poulet', 90]] }]),
      plan: plan({ days: [{ label: 'Lundi', dayType: 'courte', seed: 7, adjust: 1, meals: [['Dîner', 'perso-m1']], removed: [], tweaks: [['Dîner', 'perso-m1', 1, 'courgette', 85], ['Dîner', 'perso-m1', 2, 'filet-poulet', 100]] }] }),
    },
  };
  const r = parseBackup(JSON.stringify(v4));
  assert.equal(r.ok, true);
  const items = r.data.meals[0].items;
  near2(items[0][1], 240 / 2.4); near2(items[1][1], 170 / 0.85);
  assert.deepEqual(items[2], ['filet-poulet', 120], 'un aliment déjà cru ne change pas');
  assert.deepEqual(items[3], ['perso-f1', 50], 'un aliment perso ne change pas');
  // valeurs pour 100 g : cru = cuit × coef ; une portion garde les mêmes macros (kcal d'une quantité cuite = kcal de la quantité crue)
  const riz = r.data.foodEdits['riz-complet'].per100;
  near2(riz.kcal, 130 * 2.6); near2(riz.protein, 3 * 2.6);
  assert.deepEqual(r.data.foodEdits['filet-poulet'].per100, { kcal: 110, protein: 22, carbs: 0, fat: 2, fiber: 0 });
  assert.deepEqual(r.data.foodEdits.oignon, { note: 'x' }, 'une modification sans valeurs ne change pas');
  // retouches
  near2(r.data.day.items[0].tweaks[0][2], 288 / 2.4); assert.deepEqual(r.data.day.items[0].tweaks[1], [2, 'filet-poulet', 90]);
  const pt = r.data.plan.days[0].tweaks;
  near2(pt[0][4], 85 / 0.85); assert.deepEqual(pt[1], ['Dîner', 'perso-m1', 2, 'filet-poulet', 100]);
});

test('format 5 : la migration conserve les macros d\'une portion (quantité convertie × valeurs converties)', () => {
  const per = { kcal: 145, protein: 5.6, carbs: 27, fat: 1, fiber: 4.2 };
  const before = 240 / 100 * per.kcal;
  const out = migrate({ format: 4, data: { meals: [meal('m', 'M', [['pates-completes', 240]])], foodEdits: { 'pates-completes': { per100: per } } } });
  const after = out.meals[0].items[0][1] / 100 * out.foodEdits['pates-completes'].per100.kcal;
  near2(after, before, 0.05);
});

test('format 5 : données de forme inattendue, ou déjà au format courant : rien ne casse, rien n\'est converti deux fois', () => {
  for (const d of [null, undefined, 'x', 3, [], {}, { meals: 'x', foodEdits: 'y', day: 'z', plan: 4 }, { meals: [null, { items: 'x' }, { items: [['pates-completes', 'beaucoup'], 'x', ['pates-completes', -3]] }] }]) {
    assert.doesNotThrow(() => MIGRATIONS[4](d));
  }
  const cur = serialize(user({ meals: [meal('m', 'M', [['pates-completes', 100]])] }));
  assert.deepEqual(parseBackup(cur).data.meals[0].items, [['pates-completes', 100]], 'un fichier de format 5 n\'est pas converti');
  assert.deepEqual(MIGRATIONS[4]({ meals: [{ id: 'a', name: 'A', items: [['pates-completes', 'beaucoup'], ['pates-completes', -3]] }] }).meals[0].items, [['pates-completes', 'beaucoup'], ['pates-completes', -3]]);
});

test('format 5 : une sauvegarde de format 0 à 3 passe aussi par la conversion', () => {
  for (const format of [1, 2, 3, 4]) {
    const r = parseBackup(JSON.stringify({ app: APP, format, data: { profile: { ...FICTIVE }, meals: [meal('m', 'M', [['riz-complet', 130]])], foods: [], foodEdits: {}, deletedFoods: [], replacements: {} } }));
    near2(r.data.meals[0].items[0][1], 130 / 2.6);
  }
});

test('stockage local : migration unique des données d\'un navigateur déjà utilisé (clé format présente, dataFormat absente)', () => {
  const store = new Map(Object.entries({ format: 1, profile: { ...FICTIVE }, meals: [meal('m', 'M', [['semoule', 270], ['perso-f1', 10]])], foodEdits: { semoule: { per100: { kcal: 128, protein: 4.5, carbs: 25, fat: 0.5, fiber: 1.5 } } }, day: day([{ meal: 'm', base: 1, tweaks: [[0, 'semoule', 297]] }]), plan: null }));
  const kv = { get: (k) => (store.has(k) ? structuredClone(store.get(k)) : undefined), set: (k, v) => store.set(k, v) };
  assert.equal(migrateLocal(kv), 4);
  near2(store.get('meals')[0].items[0][1], 270 / 2.7); assert.deepEqual(store.get('meals')[0].items[1], ['perso-f1', 10]);
  near2(store.get('foodEdits').semoule.per100.kcal, 128 * 2.7);
  near2(store.get('day').items[0].tweaks[0][2], 297 / 2.7);
  assert.equal(store.get('dataFormat'), FORMAT);
  assert.equal(store.has('plan') && store.get('plan') === null, true, 'une valeur nulle reste nulle');
  const once = JSON.stringify([...store]);
  assert.equal(migrateLocal(kv), FORMAT, 'deuxième passage : rien à migrer');
  assert.equal(JSON.stringify([...store]), once, 'idempotent : rien n\'est converti deux fois');
});

test('stockage local : un navigateur neuf n\'a rien à migrer et reçoit le format courant', () => {
  const store = new Map();
  const kv = { get: (k) => (store.has(k) ? store.get(k) : undefined), set: (k, v) => store.set(k, v) };
  assert.equal(migrateLocal(kv), FORMAT);
  assert.deepEqual([...store], [['dataFormat', FORMAT]]);
  assert.ok(STORED_KEYS.includes('plan') && STORED_KEYS.includes('day') && STORED_KEYS.includes('foodEdits'));
});

// ------------------------------------------------------------------ lot 2 : mois du planning (champ facultatif, format 6 inchangé)
test('planning : month conservé par la sauvegarde (aller-retour) ; un planning de format 6 sans month est lu avec month: null', () => {
  assert.equal(FORMAT, 6, 'le champ month est facultatif : le format de sauvegarde ne change pas');
  const u = user({ profile: { ...FICTIVE }, plan: plan({ month: 7 }) });
  const r = parseBackup(serialize(u, new Date('2026-11-29T10:00:00Z')));
  assert.equal(r.ok, true);
  assert.equal(r.data.plan.month, 7);
  assert.deepEqual(r.data.plan, current(plan({ month: 7 })));
  const v6 = { app: APP, format: 6, exportedAt: '2026-11-28T10:00:00.000Z', data: { ...emptyUser(), profile: { ...FICTIVE }, plan: plan() } };
  assert.ok(!('month' in v6.data.plan));
  const old = parseBackup(JSON.stringify(v6));
  assert.equal(old.ok, true);
  assert.equal(old.data.plan.month, null);
  const bad = parseBackup(JSON.stringify({ ...v6, data: { ...v6.data, plan: plan({ month: 13 }) } }));
  assert.equal(bad.data.plan.month, null, 'mois invalide écarté sans rejeter le planning');
});

test('fusion : le mois du planning suit le planning de la sauvegarde', () => {
  const cur = user({ plan: plan({ seed: 1, month: 3 }) });
  const inc = user({ plan: current(plan({ seed: 2, month: 9 })) });
  assert.equal(mergeBackup(cur, inc, 'replace').user.plan.month, 9);
  assert.equal(mergeBackup(cur, inc, 'keep').user.plan.month, 3, 'garder l\'existant : le planning actuel reste');
});
