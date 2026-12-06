// tests/sync/file.test.mjs — fichier distant (§ 3.6) : sérialisation canonique et lecture avec les contrôles du tableau du § 6.3.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, serialize } from '../../src/sync/file.js';
import { toRecordMap, stamp } from '../../src/sync/merge.js';
import { toRecords } from '../../src/sync/records.js';
import { createClock } from '../../src/sync/hlc.js';
import { fictiveUser } from './fixtures.mjs';
import { A, B, dead, live, t } from './helpers.mjs';

const FORMAT = 8;
const doc = (over = {}) => JSON.stringify({ app: 'nutricible', syncFormat: 1, dataFormat: FORMAT, records: { 'meal/m1': live(t(100, 0, A), { id: 'm1' }) }, ...over });

test('sérialisation : en-tête, un enregistrement par ligne, clés triées, JSON valide, indépendante de l\'ordre d\'insertion', () => {
  const records = { 'meal/b': live(t(100, 0, A), { name: 'B', id: 'b' }), 'food/a': dead(t(200, 1, B)), 'meal/a': live(t(300, 0, A), { id: 'a', name: 'A' }) };
  const text = serialize(records, { dataFormat: FORMAT });
  assert.equal(text, [
    '{', '"app": "nutricible",', '"syncFormat": 1,', '"dataFormat": 8,', '"records": {',
    `"food/a": {"t":"${t(200, 1, B)}","x":1},`,
    `"meal/a": {"t":"${t(300, 0, A)}","v":{"id":"a","name":"A"}},`,
    `"meal/b": {"t":"${t(100, 0, A)}","v":{"id":"b","name":"B"}}`,
    '}', '}', '',
  ].join('\n'));
  assert.doesNotThrow(() => JSON.parse(text));
  const reversed = Object.fromEntries(Object.entries(records).reverse());
  assert.equal(serialize(reversed, { dataFormat: FORMAT }), text);
  assert.equal(serialize(records, { dataFormat: FORMAT }), text, 'stable');
  assert.equal(text.split('\n').length, 5 + 3 + 3, 'trois enregistrements : trois lignes');
});

test('sérialisation : fichier sans enregistrement, dataFormat invalide refusé', () => {
  const text = serialize({}, { dataFormat: FORMAT });
  assert.deepEqual(JSON.parse(text), { app: 'nutricible', syncFormat: 1, dataFormat: FORMAT, records: {} });
  assert.equal(parse(text, { dataFormat: FORMAT }).status, 'ok');
  for (const bad of [0, -1, 1.5, '8', undefined]) assert.throws(() => serialize({}, { dataFormat: bad }), TypeError, String(bad));
});

test('aller-retour : parse(serialize(r)) redonne les enregistrements, y compris sur un vrai profil fictif', () => {
  const meta = {};
  const u = fictiveUser(10, 5);
  stamp(meta, toRecords(u), createClock({ deviceId: A, now: () => 5000 }));
  const records = { ...toRecordMap(meta, toRecords(u)), 'future/z': live(t(1, 0, B), [1, { a: 'é\n"' }]), 'meal/gone': dead(t(2, 0, B)) };
  const res = parse(serialize(records, { dataFormat: FORMAT }), { dataFormat: FORMAT });
  assert.equal(res.status, 'ok');
  assert.equal(res.dataFormat, FORMAT);
  assert.equal(res.skipped, 0);
  assert.deepEqual(res.records, records);
});

test('§ 6.3 : texte non JSON, application différente, records absent ou non objet → invalid (erreur de format, aucune écriture)', () => {
  const invalid = (text) => { const r = parse(text, { dataFormat: FORMAT }); assert.deepEqual([r.status, r.records, r.skipped], ['invalid', {}, 0], String(text).slice(0, 40)); };
  for (const text of ['', 'pas du json', '{"app": ', 'null', '[]', '42', undefined, null, doc({ app: 'autre' }), doc({ app: undefined }), doc({ records: undefined }), doc({ records: [] }), doc({ records: null }), doc({ records: 'x' })]) invalid(text);
  for (const over of [{ syncFormat: undefined }, { syncFormat: 0 }, { syncFormat: '1' }, { dataFormat: undefined }, { dataFormat: 0 }, { dataFormat: 7.5 }, { dataFormat: '8' }]) invalid(doc(over));
});

test('§ 6.3 : syncFormat plus récent → blocked ; dataFormat plus récent → blocked et aucun enregistrement exposé', () => {
  const future = parse(doc({ syncFormat: 2, records: 'autre structure' }), { dataFormat: FORMAT });
  assert.deepEqual([future.status, future.records], ['blocked', {}]);
  const newer = parse(doc({ dataFormat: FORMAT + 1 }), { dataFormat: FORMAT });
  assert.deepEqual([newer.status, newer.records, newer.dataFormat], ['blocked', {}, FORMAT + 1]);
});

test('§ 6.3 : dataFormat plus ancien → upgrade (enregistrements fournis) ; format courant → ok', () => {
  const old = parse(doc({ dataFormat: 5 }), { dataFormat: FORMAT });
  assert.equal(old.status, 'upgrade');
  assert.equal(old.dataFormat, 5);
  assert.deepEqual(Object.keys(old.records), ['meal/m1']);
  const now = parse(doc(), { dataFormat: FORMAT });
  assert.deepEqual([now.status, now.dataFormat, now.skipped], ['ok', FORMAT, 0]);
});

test('§ 6.3 : un enregistrement sans t texte, ou ni v ni x, est ignoré et compté ; types inconnus et valeurs non contrôlées sont conservés', () => {
  const records = {
    'meal/ok': live(t(1, 0, A), { id: 'ok' }), 'meal/gone': dead(t(2, 0, A)),
    'meal/sans-t': { v: 1 }, 'meal/t-nombre': { t: 5, v: 1 }, 'meal/t-vide': { t: '', v: 1 }, 'meal/sans-v-ni-x': { t: t(3, 0, A) },
    'meal/null': null, 'meal/texte': 'x', 'meal/liste': [],
    'future/z': live(t(4, 0, A), 'inconnu'), 'meal/sans-nom': live(t(5, 0, A), { id: 'sans-nom' }), 'profile': live(t(6, 0, A), null),
  };
  const res = parse(doc({ records }), { dataFormat: FORMAT });
  assert.equal(res.status, 'ok');
  assert.equal(res.skipped, 7);
  assert.deepEqual(Object.keys(res.records).sort(), ['future/z', 'meal/gone', 'meal/ok', 'meal/sans-nom', 'profile']);
  assert.deepEqual(res.records['meal/gone'], { t: t(2, 0, A), x: 1 });
});
