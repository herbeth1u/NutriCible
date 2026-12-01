// tests/activity.test.mjs : src/activity.js, les calories actives d'un jour (lecture bornée d'une saisie, message de correction).
import test from 'node:test';
import assert from 'node:assert/strict';
import { activityNote, clampActive } from '../src/activity.js';
import { FICTIVE, world } from './helpers.mjs';

const CONFIG = { activity: { max: 6000, step: 10 } };

test('clampActive : entier de 0 au maximum ; vide, négatif et non numérique valent 0 ; jamais refusé', () => {
  const c = (v) => clampActive(v, CONFIG);
  assert.equal(c(0), 0);
  assert.equal(c(375), 375);
  assert.equal(c('1500'), 1500);
  assert.equal(c(' 450 '), 450);
  assert.equal(c(374.6), 375, 'arrondi à l\'unité');
  assert.equal(c(6000), 6000);
  assert.equal(c(6001), 6000, 'au-delà du maximum : le maximum');
  assert.equal(c('9999999'), 6000);
  for (const v of ['', '   ', null, undefined, 'abc', NaN, -1, '-250', -0.4, {}, [], true]) assert.equal(c(v), 0, `${JSON.stringify(v)} : lu comme 0`);
});

test('clampActive : le maximum vient de la configuration, avec un repli sans configuration', () => {
  assert.equal(clampActive(5000, { activity: { max: 3000 } }), 3000);
  assert.equal(clampActive(5000, { activity: { max: 8000 } }), 5000);
  assert.equal(clampActive(7000, undefined), 6000, 'sans configuration : maximum de src/day.js');
  assert.equal(clampActive(7000, {}), 6000);
});

test('activityNote : rien quand la saisie est lue telle quelle, une phrase quand elle est corrigée', () => {
  assert.equal(activityNote('375', 6000), '');
  assert.equal(activityNote(0, 6000), '');
  assert.equal(activityNote('6000', 6000), '');
  assert.match(activityNote('', 6000), /vide.*0 kcal/);
  assert.match(activityNote(null, 6000), /vide/);
  assert.match(activityNote('abc', 6000), /non numérique.*0 kcal/);
  assert.match(activityNote('-250', 6000), /négative.*0 kcal/);
  assert.match(activityNote('6001', 6000), /ramenée à 6\s?000 kcal/);
  assert.match(activityNote('12.4', 6000), /Arrondie à 12 kcal/);
});

test('activityNote et clampActive disent la même chose : la valeur annoncée est celle qui est lue', () => {
  for (const raw of ['', '-3', '6001', '99999', '12.6', 'x']) {
    const read = clampActive(raw, CONFIG);
    const note = activityNote(raw, CONFIG.activity.max);
    assert.ok(note !== '', `${raw} est corrigée : un message`);
    const said = note.match(/(\d[\d\s ]*) kcal/);
    if (said) assert.equal(Number(said[1].replace(/\D/g, '')), read, `${raw} : le message annonce ${read}`);
  }
});
