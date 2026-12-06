// tests/sync/upgrade.test.mjs — mise à niveau d'un dépôt resté dans un ancien format (§ 6.3, cas 30 à 32) : fixtures des formats 1 à 7, résultat égal à la migration directe d'une sauvegarde.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMAT } from '../../src/store/format/migrations.js';
import { sanitizeUser } from '../../src/store/format/sanitize.js';
import { fromFile } from '../format/files.mjs';
import { migrateInMemory } from '../../src/store/sync-remote.js';
import { upgradeRemote } from '../../src/sync/upgrade.js';
import { fromRecords, toRecords, fingerprint } from '../../src/sync/records.js';
import { liveValues } from '../../src/sync/merge.js';
import { createClock } from '../../src/sync/hlc.js';
import { serialize, parse } from '../../src/sync/file.js';
import { NOW, rec, tomb, REMOTE } from './connect-helpers.mjs';
import { backup, remoteOf, ricemeal } from './upgrade-fixtures.mjs';

const clock = () => createClock({ deviceId: 'aaaaaaaa', now: () => NOW });
const upgrade = (f, records = remoteOf(f)) => upgradeRemote({ records, fromFormat: f, toFormat: FORMAT, migrate: migrateInMemory, clock: clock() });
const stateOf = (records) => sanitizeUser(fromRecords(liveValues(records)));

for (const f of [1, 2, 3, 4, 5, 6, 7]) {
  test(`mise à niveau du dépôt de format ${f} : l'état obtenu est celui de la migration directe d'une sauvegarde du même format`, () => {
    const direct = fromFile(backup(f));
    assert.equal(direct.ok, true);
    const up = upgrade(f);
    assert.equal(up.dataFormat, FORMAT);
    assert.deepEqual(stateOf(up.records), direct.data);
    assert.ok(up.changed.length > 0, 'au moins le profil (longActiveKcal) ou les repas changent');
    assert.deepEqual(up.changed, [...up.changed].sort(), 'clés triées');
  });
}

test('seuls les enregistrements modifiés par la migration reçoivent un horodatage neuf, supérieur à tout le fichier ; les autres gardent le leur', () => {
  const records = remoteOf(4);
  const before = structuredClone(records);
  const up = upgrade(4, records);
  assert.deepEqual(records, before, 'l\'entrée n\'est pas modifiée');
  const top = Object.values(records).map((r) => r.t).sort().at(-1);
  for (const [key, r] of Object.entries(up.records)) {
    if (up.changed.includes(key)) assert.ok(r.t > top, `${key} : horodatage neuf`);
    else assert.equal(r, records[key], `${key} : inchangé`);
  }
  assert.ok(up.changed.includes('meal/perso-m1') && up.changed.includes('profile') && up.changed.includes('day') && up.changed.includes('plan'));
  assert.ok(!up.changed.includes('del/kiwi'), 'le masquage n\'est pas touché');
  assert.ok(!up.changed.includes('repl/perso-m1/banane'));
  const stamps = up.changed.map((k) => up.records[k].t);
  assert.equal(new Set(stamps).size, stamps.length, 'horodatages deux à deux distincts et croissants');
  assert.deepEqual(stamps, [...stamps].sort());
});

test('conversion 4 → 5 vérifiée en valeur : le riz passe de cuit à cru (÷ 2,6) dans les repas et les retouches, la valeur du recueil est convertie', () => {
  const up = upgrade(4);
  const m = up.records['meal/perso-m1'].v;
  assert.deepEqual(m.items[0], ['riz-complet', 100], '260 g cuit ÷ 2,6 = 100 g cru');
  assert.deepEqual(m.items[1], ['banane', 100]);
  assert.deepEqual(up.records.day.v.items[1].tweaks, [[0, 'riz-complet', 100]]);
  assert.equal(up.records['edit/riz-complet'].v.per100.kcal, 338, '130 kcal × 2,6');
});

test('pierres tombales, clés de type inconnu et valeurs invalides : conservées telles quelles, jamais ressuscitées', () => {
  const records = { ...remoteOf(5), 'meal/perso-m3': tomb(NOW, REMOTE), 'future/x': rec(NOW, REMOTE, { a: 1 }), 'del/ancien': tomb(NOW - 5, REMOTE) };
  const up = upgrade(5, records);
  assert.deepEqual(up.records['meal/perso-m3'], records['meal/perso-m3']);
  assert.deepEqual(up.records['future/x'], records['future/x']);
  assert.deepEqual(up.records['del/ancien'], records['del/ancien']);
  assert.ok(!stateOf(up.records).meals.some((x) => x.id === 'perso-m3'));
});

test('un dépôt déjà à jour pour le contenu (rien à migrer) ne réécrit aucun enregistrement', () => {
  const current = Object.fromEntries([...toRecords(fromFile(backup(8)).data)].map(([k, v], i) => [k, rec(NOW - 9_000 + i, REMOTE, v)]));
  const up = upgrade(7, current);
  assert.deepEqual(up.changed, []);
  assert.deepEqual(up.records, current);
  assert.equal(up.dataFormat, FORMAT, 'le fichier est tout de même réécrit au format courant');
});

test('l\'horloge dépasse tout ce que contient le fichier, même s\'il vient du futur (horloge locale en retard)', () => {
  const records = { ...remoteOf(7), 'meal/perso-m1': rec(NOW + 86_400_000, REMOTE, ricemeal('perso-m1')) };
  const up = upgrade(7, records);
  assert.ok(up.records.profile.t > records['meal/perso-m1'].t);
});

test('la mise à niveau est idempotente : relire le résultat comme un fichier de format 8 ne migre plus rien', () => {
  const up = upgrade(6);
  const text = serialize(up.records, { dataFormat: up.dataFormat });
  const again = parse(text, { dataFormat: FORMAT });
  assert.equal(again.status, 'ok');
  assert.deepEqual(again.records, up.records);
  assert.equal(fingerprint(stateOf(again.records)), fingerprint(fromFile(backup(6)).data));
});

test('upgradeRemote refuse un sens inverse ou un format égal ; migrateInMemory refuse un format d\'arrivée autre que le courant', () => {
  assert.throws(() => upgradeRemote({ records: {}, fromFormat: 8, toFormat: 8, migrate: migrateInMemory, clock: clock() }), RangeError);
  assert.throws(() => upgradeRemote({ records: {}, fromFormat: 9, toFormat: 8, migrate: migrateInMemory, clock: clock() }), RangeError);
  assert.throws(() => migrateInMemory({}, 4, 6), RangeError);
});

test('MIGRATIONS s\'applique en mémoire : migrateInMemory ne touche ni le stockage ni l\'entrée', () => {
  const user = fromRecords(liveValues(remoteOf(4)));
  const copy = structuredClone(user);
  const out = migrateInMemory(user, 4, FORMAT);
  assert.deepEqual(user, copy, 'l\'entrée n\'est pas modifiée');
  assert.deepEqual(out.meals[0].items[0], ['riz-complet', 100]);
});
