import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeBackup } from '../../src/backup.js';
import { food, meal, user, day, WEEK, plan, current } from './fixtures.mjs';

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
  const inc = user({ meals: [meal('m9', 'Mon repas')], day: day([{ meal: 'm9', base: 1 }, { meal: 'col-fb-noix-miel', base: 1 }]), plan: plan({ days: [{ label: 'Lundi', active: 0, cheat: false, seed: 1, meals: [['Dîner', 'm9']] }] }) });
  const ren = mergeBackup(cur, inc, 'rename').user;
  const copy = ren.meals.find((m) => m.name === 'Mon repas (importé)');
  assert.deepEqual(ren.day.items.map((it) => it.meal), [copy.id, 'col-fb-noix-miel']);
  assert.deepEqual(ren.plan.days[0].meals, [['Dîner', copy.id]]);
  const keep = mergeBackup(cur, inc, 'keep').user;
  assert.deepEqual(keep.day.items.map((it) => it.meal), ['m1', 'col-fb-noix-miel'], 'fusionné avec le repas existant');
  assert.deepEqual(keep.plan.days[0].meals, [['Dîner', 'm1']]);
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

test('lot D : la fusion remappe aussi les repas retirés (repas perso renommés ou fusionnés à l\'import)', () => {
  const cur = user({ meals: [meal('m1', 'Mon repas')] });
  const inc = user({ meals: [meal('m9', 'Mon repas')], plan: plan({ adjust: 1.1, days: [{ label: 'Lundi', active: 0, cheat: false, seed: 1, adjust: 0.8, meals: [['Déjeuner', 'dej-pois-casses-poulet']], removed: [['Dîner', 'm9']] }] }) });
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

test('fusion format 4 : mealId et foodId des retouches suivent les renommages (planning et « Ma journée »)', () => {
  const cur = user({ meals: [meal('m1', 'Mon repas')], foods: [food('f1', 'Mon aliment')] });
  const inc = user({
    foods: [food('f9', 'Mon aliment')], meals: [meal('m9', 'Mon repas', [['f9', 100]])],
    day: day([{ meal: 'm9', base: 1, tweaks: [[0, 'f9', 120]] }, { meal: 'col-fb-noix-miel', base: 1 }]),
    plan: plan({ days: [{ label: 'Lundi', active: 0, cheat: false, seed: 1, adjust: 1, meals: [['Dîner', 'm9'], ['Déjeuner', 'dej-x']], removed: [], tweaks: [['Dîner', 'm9', 0, 'f9', 120]] }, { label: 'Mardi', active: 0, cheat: false, seed: 2, adjust: 1, meals: [['Dîner', 'dej-y']], removed: [] }] }),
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
  const { usableTweaks, tweakLimits } = await import('../../src/tweaks.js');
  const cur = user({ meals: [meal('m1', 'Mon repas', [['banane', 100]])] });
  const inc = user({ meals: [meal('m9', 'Mon repas', [['kiwi', 100]])], plan: plan({ days: [{ label: 'Lundi', active: 0, cheat: false, seed: 1, adjust: 1, meals: [['Dîner', 'm9']], removed: [], tweaks: [['Dîner', 'm9', 0, 'kiwi', 120]] }] }) });
  const keep = mergeBackup(cur, inc, 'keep').user;
  assert.deepEqual(keep.plan.days[0].meals, [['Dîner', 'm1']]);
  assert.deepEqual(keep.plan.days[0].tweaks, [['Dîner', 'm1', 0, 'kiwi', 120]], 'conservée dans les données');
  const existing = { cheat: null, incomplete: false, lines: [{ kind: 'food', id: 'banane', qty: 100, missing: false, food: { name: 'Banane' } }] };
  const limits = { bounds: { min: 0.5, max: 2 }, major: { min: 0.7, max: 1.3 } };
  assert.deepEqual(usableTweaks(existing, [[0, 'kiwi', 120]], limits), [], 'ignorée à la lecture : la ligne n\'est plus le même aliment');
  assert.equal(typeof tweakLimits, 'function');
});

test('fusion : le mois du planning suit le planning de la sauvegarde', () => {
  const cur = user({ plan: plan({ seed: 1, month: 3 }) });
  const inc = user({ plan: current(plan({ seed: 2, month: 9 })) });
  assert.equal(mergeBackup(cur, inc, 'replace').user.plan.month, 9);
  assert.equal(mergeBackup(cur, inc, 'keep').user.plan.month, 3, 'garder l\'existant : le planning actuel reste');
});
