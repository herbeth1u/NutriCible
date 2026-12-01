import test from 'node:test';
import assert from 'node:assert/strict';
import { APP, FORMAT, backupFileName, emptyUser, mergeBackup, parseBackup, serialize } from '../../src/backup.js';
import { food, meal, user, day, WEEK, plan, current } from './fixtures.mjs';
import { FICTIVE } from '../helpers.mjs';

/** Planning ajusté (semaine ×0,9, jour ×1,2) dont un repas perso est retiré le lundi. */
const adjustedPlan = () => plan({
  adjust: 0.9,
  days: [
    { label: 'Lundi', active: 375, cheat: false, seed: 7, adjust: 1.2, meals: [['Déjeuner', 'dej-pois-casses-poulet']], removed: [['Dîner', 'perso-m1']] },
    { label: 'Mardi', active: 375, cheat: true, seed: 8, adjust: 1, meals: [], removed: [['Repas plaisir', 'pla-cheat-buffet']] },
  ],
});

const tweakedPlan = () => plan({ days: [{ label: 'Lundi', active: 375, cheat: false, seed: 7, adjust: 1, meals: [['Dîner', 'perso-m1'], ['Déjeuner', 'dej-pois-casses-poulet']], removed: [['Collation', 'col-fb-noix-miel']], tweaks: [['Dîner', 'perso-m1', 0, 'perso-f1', 120.5], ['Collation', 'col-fb-noix-miel', 1, 'noix', 15]] }] });

const tweakedDay = () => day([{ meal: 'col-fb-noix-miel', base: 1, tweaks: [[0, 'fromage-blanc-0', 170]] }, { meal: 'perso-m1', base: 0.75, own: 1.5 }]);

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
  assert.equal(FORMAT, 8, 'format courant');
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

test('format courant : le fichier contient « Ma journée », le planning et la semaine type', () => {
  assert.equal(FORMAT, 8);
  const f = JSON.parse(serialize(user({ day: day(), plan: plan(), week: WEEK })));
  assert.equal(f.format, 8);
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

test('lot D : aller-retour sans perte d\'un planning ajusté avec des repas retirés (sauvegarde puis restauration)', () => {
  const u = user({ profile: { ...FICTIVE }, meals: [meal('perso-m1', 'Mon repas')], plan: adjustedPlan() });
  const r = parseBackup(serialize(u));
  assert.equal(r.ok, true);
  assert.deepEqual(r.data.plan, current(adjustedPlan()));
  assert.deepEqual(mergeBackup(user(), r.data, 'replace-all').user.plan, current(adjustedPlan()));
  assert.deepEqual(mergeBackup(user({ meals: [meal('perso-m1', 'Mon repas')] }), r.data, 'keep').user.plan, current(adjustedPlan()), 'pas de planning : celui de la sauvegarde');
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

test('planning : month conservé par la sauvegarde (aller-retour) ; un planning de format 6 sans month est lu avec month: null', () => {
  assert.ok(FORMAT >= 6, "le champ month est facultatif : il n'a pas fait changer le format de sauvegarde");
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
