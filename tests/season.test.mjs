import test from 'node:test';
import assert from 'node:assert/strict';
import { MONTH_LABELS, MONTH_NAMES, effectiveMonth, inSeason, intersectMonths, isMonth, isValidMonths, mealInSeason, monthOfDate, monthsLabel, monthsRunsLabel, monthsToRange, rangeToMonths } from '../src/season.js';
import { sanitizeMonth } from '../src/prefs.js';

test('months : plages cycliques contiguës valides', () => {
  for (const a of [[3, 4, 5, 6, 7, 8, 9], [1, 2, 12], [8], [1, 12], [1, 2, 3, 4, 5, 10, 11, 12], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]]) assert.equal(isValidMonths(a), true, JSON.stringify(a));
});

test('months : valeurs invalides (jamais d\'exception)', () => {
  const bad = [[1, 3], [3, 2], [2, 2], [0], [13], [1.5], [], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 'mars', null, undefined, 5, {}, ['1'], [1, 2, 4, 5]];
  for (const a of bad) assert.equal(isValidMonths(a), false, JSON.stringify(a));
});

test('rangeToMonths / monthsToRange : aller-retour pour les 144 couples', () => {
  for (let from = 1; from <= 12; from += 1) {
    for (let to = 1; to <= 12; to += 1) {
      const months = rangeToMonths(from, to);
      const len = ((to - from + 12) % 12) + 1;
      if (len === 12) { assert.equal(months, null, `${from}→${to}`); continue; }
      assert.equal(isValidMonths(months), true, `${from}→${to}`);
      assert.equal(months.length, len);
      assert.deepEqual(monthsToRange(months), { from, to }, `${from}→${to}`);
    }
  }
  assert.equal(rangeToMonths(null, 5), null);
  assert.equal(rangeToMonths(3, null), null);
  assert.equal(rangeToMonths(0, 5), null);
  assert.deepEqual(rangeToMonths(11, 2), [1, 2, 11, 12]);
  assert.deepEqual(monthsToRange(undefined), { from: null, to: null });
});

test('monthsLabel : plage, mois seul, toute l\'année', () => {
  assert.equal(monthsLabel([3, 4, 5, 6, 7, 8, 9]), 'mars–sept.');
  assert.equal(monthsLabel([1, 2, 12]), 'déc.–févr.');
  assert.equal(monthsLabel([8]), 'août');
  assert.equal(monthsLabel(undefined), "Toute l'année");
  assert.equal(monthsLabel([1, 3]), "Toute l'année");
  assert.equal(MONTH_LABELS.length, 12);
  assert.equal(MONTH_NAMES.length, 12);
});

test('inSeason : absent ou invalide = toute l\'année', () => {
  assert.equal(inSeason(undefined, 7), true);
  assert.equal(inSeason(null, 7), true);
  assert.equal(inSeason([1, 3], 7), true);
  assert.equal(inSeason([6, 7, 8], 7), true);
  assert.equal(inSeason([6, 7, 8], 12), false);
});

test('intersectMonths : null sans fenêtre, intersection, vide si disjointes, fenêtre invalide ignorée', () => {
  assert.equal(intersectMonths([]), null);
  assert.equal(intersectMonths([undefined, null]), null);
  assert.equal(intersectMonths(undefined), null);
  assert.deepEqual(intersectMonths([[3, 4, 5], [4, 5, 6]]), [4, 5]);
  assert.deepEqual(intersectMonths([[6, 7], [11, 12]]), []);
  assert.deepEqual(intersectMonths([[1, 2, 12], [1, 3]]), [1, 2, 12]); // [1,3] invalide : ignorée
  assert.deepEqual(intersectMonths([[2, 3], undefined]), [2, 3]);
});

// ------------------------------------------------------------------ lot 2 : mois de référence du Planificateur
test('isMonth : entiers de 1 à 12 seulement', () => {
  for (let m = 1; m <= 12; m += 1) assert.equal(isMonth(m), true, String(m));
  for (const v of [0, 13, -1, 2.5, '5', null, undefined, NaN, Infinity, [], {}, true]) assert.equal(isMonth(v), false, String(v));
});

test('monthOfDate : mois en heure locale (1 = janvier)', () => {
  assert.equal(monthOfDate(new Date(2026, 6, 15)), 7);
  assert.equal(monthOfDate(new Date(2026, 0, 1)), 1);
  assert.equal(monthOfDate(new Date(2026, 11, 31, 23, 59)), 12);
});

test('mealInSeason : sans mois, sans fenêtre ou dans la fenêtre = de saison ; [] = jamais ; mois invalide = pas de filtre', () => {
  const m = (seasonMonths) => ({ seasonMonths });
  assert.equal(mealInSeason(m([3, 4, 5]), 4), true);
  assert.equal(mealInSeason(m([3, 4, 5]), 7), false);
  assert.equal(mealInSeason(m(null), 7), true, 'aucune fenêtre');
  assert.equal(mealInSeason({}, 7), true, 'seasonMonths absent');
  assert.equal(mealInSeason(null, 7), true, 'repas absent');
  assert.equal(mealInSeason(m([]), 7), false, 'aucun mois commun : jamais de saison');
  for (const month of [null, undefined, 0, 13, 2.5, '7']) {
    assert.equal(mealInSeason(m([3, 4, 5]), month), true, `mois ${month}`);
    assert.equal(mealInSeason(m([]), month), true, `mois ${month} : pas de filtre`);
  }
});

test('monthsRunsLabel : suites calendaires (décembre voisin de janvier), « Aucun mois », « Toute l\'année »', () => {
  assert.equal(monthsRunsLabel([2, 10, 11]), 'févr., oct.–nov.');
  assert.equal(monthsRunsLabel([1, 2, 12]), 'déc.–févr.');
  assert.equal(monthsRunsLabel([3, 4, 5, 6, 7, 8, 9]), 'mars–sept.');
  assert.equal(monthsRunsLabel([8]), 'août');
  assert.equal(monthsRunsLabel([1, 12]), 'déc.–janv.');
  assert.equal(monthsRunsLabel([1, 3, 5]), 'janv., mars, mai', 'mois isolés : pas de tiret');
  assert.equal(monthsRunsLabel([5, 3, 3, 1]), 'janv., mars, mai', 'trié, sans doublon');
  assert.equal(monthsRunsLabel([]), 'Aucun mois');
  assert.equal(monthsRunsLabel(null), "Toute l'année");
  assert.equal(monthsRunsLabel(undefined), "Toute l'année");
  assert.equal(monthsRunsLabel([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]), "Toute l'année");
});

test('effectiveMonth : le mois forcé l\'emporte, sinon l\'horloge, sinon null', () => {
  assert.equal(effectiveMonth(7, 3), 7);
  assert.equal(effectiveMonth(null, 3), 3);
  assert.equal(effectiveMonth(undefined, 3), 3);
  assert.equal(effectiveMonth(13, 3), 3, 'forçage invalide ignoré');
  assert.equal(effectiveMonth(null, null), null);
  assert.equal(effectiveMonth(0, 13), null);
});

test('sanitizeMonth : 1–12 accepté, tout le reste donne null (aucun forçage)', () => {
  for (let m = 1; m <= 12; m += 1) assert.equal(sanitizeMonth(m), m);
  for (const v of [0, 13, 2.5, '5', null, undefined, NaN, {}, [], true, -1]) assert.equal(sanitizeMonth(v), null, String(v));
});
