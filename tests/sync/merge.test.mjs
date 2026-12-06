// tests/sync/merge.test.mjs — horodatage des changements (stamp) et fusion (§ 3.4, § 3.5, § 4.4) ; invariants 1, 2, 6, 7 et simulation du § 4.1.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createClock } from '../../src/sync/hlc.js';
import { liveValues, merge, stamp, toRecordMap } from '../../src/sync/merge.js';
import { fromRecords, toRecords } from '../../src/sync/records.js';
import { fictiveUser, richUser } from './fixtures.mjs';
import { A, B, OFFSETS, dead, live, metaOf, mulberry32, randomRecords, simulate, t } from './helpers.mjs';

const clockOf = (deviceId, ms = 1000) => createClock({ deviceId, now: () => ms });
const freeze = (o) => { for (const v of Object.values(o)) if (v !== null && typeof v === 'object') freeze(v); return Object.freeze(o); };

test('§ 4.4 : les 9 cas de référence, dans les deux sens (la fusion est commutative)', () => {
  const cases = [
    ['1 le local est plus récent', { m1: live(t(100, 0, A), 1) }, { m1: live(t(50, 0, B), 2) }, { m1: live(t(100, 0, A), 1) }],
    ['2 compteur supérieur', { m1: live(t(100, 0, A), 1) }, { m1: live(t(100, 1, B), 2) }, { m1: live(t(100, 1, B), 2) }],
    ['3 appareil B > A à égalité', { m1: live(t(100, 0, A), 1) }, { m1: live(t(100, 0, B), 2) }, { m1: live(t(100, 0, B), 2) }],
    ['4 la pierre tombale plus récente supprime', { m1: live(t(100, 0, A), 1) }, { m1: dead(t(200, 0, B)) }, { m1: dead(t(200, 0, B)) }],
    ['5 le local plus récent ressuscite', { m1: live(t(300, 0, A), 1) }, { m1: dead(t(200, 0, B)) }, { m1: live(t(300, 0, A), 1) }],
    ['6 une clé d\'un seul côté est conservée, ou ajoutée', { m1: live(t(100, 0, A), 1) }, {}, { m1: live(t(100, 0, A), 1) }],
    ['7 profil vide plus récent que le profil distant : null', { profile: live(t(100, 0, A), null) }, { profile: live(t(50, 0, B), { sex: 'M' }) }, { profile: live(t(100, 0, A), null) }],
    ['8 suppression à t+10 (A), modification à t+20 (B) : la modification survit', { m1: dead(t(1010, 0, A)) }, { m1: live(t(1020, 0, B), 2) }, { m1: live(t(1020, 0, B), 2) }],
    ['9 nouvelle suppression à t+60 (A) après la modification à t+20 (B) : supprimé', { m1: dead(t(1060, 0, A)) }, { m1: live(t(1020, 0, B), 2) }, { m1: dead(t(1060, 0, A)) }],
  ];
  for (const [name, local, distant, expected] of cases) {
    const before = structuredClone([local, distant]);
    assert.deepEqual(merge(local, distant), expected, name);
    assert.deepEqual(merge(distant, local), expected, `${name} (sens inverse)`);
    assert.deepEqual([local, distant], before, `${name} : entrées inchangées`);
  }
  assert.deepEqual(merge({}, { m1: live(t(100, 0, B), 2) }), { m1: live(t(100, 0, B), 2) }, 'cas 6 inverse : ajoutée');
});

test('invariant 1 : fusion commutative, associative et idempotente sur 500 tirages aléatoires (graine fixe)', () => {
  const rand = mulberry32(42);
  for (let i = 0; i < 500; i += 1) {
    const [a, b, c] = [randomRecords(rand), randomRecords(rand), randomRecords(rand)];
    assert.deepEqual(merge(a, b), merge(b, a), 'commutative');
    assert.deepEqual(merge(merge(a, b), c), merge(a, merge(b, c)), 'associative');
    assert.deepEqual(merge(a, a), a, 'idempotente');
    assert.deepEqual(merge(merge(a, b), b), merge(a, b), 'idempotente (rejouer un échange)');
  }
});

test('invariant 1 : merge ne modifie pas ses entrées (entrées gelées)', () => {
  const rand = mulberry32(8);
  for (let i = 0; i < 100; i += 1) {
    const [a, b] = [freeze(randomRecords(rand)), freeze(randomRecords(rand))];
    assert.doesNotThrow(() => merge(a, b));
  }
});

test('invariant 2 : trois appareils qui échangent deux à deux dans un ordre aléatoire convergent vers la même fusion', () => {
  const rand = mulberry32(99);
  for (let i = 0; i < 200; i += 1) {
    const start = [randomRecords(rand, 6), randomRecords(rand, 6), randomRecords(rand, 6)];
    const state = [...start];
    const swap = (x, y) => { const m = merge(state[x], state[y]); state[x] = m; state[y] = m; };
    for (let n = 0; n < 1 + Math.floor(rand() * 8); n += 1) { const x = Math.floor(rand() * 3); swap(x, (x + 1 + Math.floor(rand() * 2)) % 3); }
    for (const [x, y] of [[0, 1], [1, 2], [0, 2], [0, 1]]) swap(x, y); // tours d'échanges complets
    const all = merge(merge(start[0], start[1]), start[2]);
    for (const s of state) assert.deepEqual(s, all);
  }
});

test('stamp : premier passage horodate tout, second passage ne signale rien, un changement ne touche que sa clé', () => {
  const u = fictiveUser(3, 2);
  const meta = {};
  const clock = clockOf(A);
  const first = stamp(meta, toRecords(u), clock);
  assert.deepEqual(first, [...toRecords(u).keys()]);
  assert.deepEqual(stamp(meta, toRecords(u), clock), []);
  const key = `meal/${u.meals[1].id}`;
  const before = meta[key];
  const edited = { ...u, meals: u.meals.map((m, i) => (i === 1 ? { ...m, name: 'Autre nom' } : m)) };
  assert.deepEqual(stamp(meta, toRecords(edited), clock), [key]);
  assert.ok(meta[key].t > before.t && meta[key].h !== before.h);
  assert.deepEqual(Object.keys(meta[key]).sort(), ['h', 't']);
  const reordered = { ...edited, meals: [...edited.meals].reverse(), foods: [...edited.foods].reverse() };
  assert.deepEqual(stamp(meta, toRecords(reordered), clock), [], 'l\'ordre des listes n\'est pas un changement');
});

test('invariant 7 : une suppression crée une pierre tombale plus récente ; elle gagne contre l\'ancienne valeur ; une clé revenue ressuscite', () => {
  const u = fictiveUser(2, 0);
  const key = `meal/${u.meals[0].id}`;
  const meta = {};
  const clock = clockOf(A);
  stamp(meta, toRecords(u), clock);
  const old = toRecordMap(meta, toRecords(u));
  const t1 = meta[key].t;

  const gone = { ...u, meals: u.meals.slice(1) };
  assert.deepEqual(stamp(meta, toRecords(gone), clock), [key]);
  assert.deepEqual(Object.keys(meta[key]).sort(), ['t', 'x']);
  assert.ok(meta[key].t > t1);
  const tomb = toRecordMap(meta, toRecords(gone));
  assert.deepEqual(tomb[key], dead(meta[key].t));
  assert.deepEqual(merge(tomb, old)[key], tomb[key], 'la pierre tombale gagne contre l\'ancienne valeur');
  assert.deepEqual(merge(old, tomb)[key], tomb[key]);
  assert.equal(liveValues(merge(old, tomb)).has(key), false);
  assert.deepEqual(stamp(meta, toRecords(gone), clock), [], 'une pierre tombale n\'est pas renouvelée');

  assert.deepEqual(stamp(meta, toRecords(u), clock), [key], 'la clé revient');
  assert.ok(meta[key].t > tomb[key].t && !meta[key].x);
  const back = toRecordMap(meta, toRecords(u));
  assert.deepEqual(merge(tomb, back)[key], back[key], 'l\'enregistrement plus récent ressuscite la clé');
  assert.deepEqual(merge(back, tomb)[key], back[key]);
});

test('singletons et types inconnus : jamais de pierre tombale ; un type inconnu est conservé par la fusion, ignoré par fromRecords', () => {
  const meta = { 'future/z': { t: t(10, 0, B), h: 'abc' } };
  const projection = toRecords(fictiveUser(1, 0));
  stamp(meta, projection, clockOf(A));
  const without = new Map([...projection].filter(([k]) => k !== 'profile' && k !== 'plan'));
  assert.deepEqual(stamp(meta, without, clockOf(A)), [], 'profile et plan absents de la projection : pas de pierre tombale');
  assert.ok(!meta.profile.x && !meta['future/z'].x);

  const remote = { 'future/z': live(t(10, 0, B), { n: 1 }), 'meal/x': live(t(11, 0, B), { id: 'x', name: 'X' }) };
  const merged = merge(toRecordMap(meta, projection), remote);
  assert.deepEqual(merged['future/z'], remote['future/z'], 'conservé tel quel');
  assert.equal(liveValues(merged).get('future/z').n, 1);
  assert.deepEqual(Object.keys(fromRecords(liveValues(merged))).sort(), ['day', 'deletedFoods', 'foodEdits', 'foods', 'meals', 'plan', 'profile', 'replacements', 'week']);
  assert.equal(Object.hasOwn(toRecordMap(meta, projection), 'future/z'), false, 'sans valeur locale, la clé vient du fichier distant (par merge)');
});

test('invariant 6 : après application de données distantes, stamp ne signale aucune clé modifiée (pas d\'écho)', () => {
  const locals = [fictiveUser(5, 3, 1), richUser()];
  const remote = { ...fictiveUser(4, 2, 2), deletedFoods: ['aliment-recueil-05'], week: richUser().week };
  for (const mine of locals) {
    const dev = { user: mine, meta: {}, clock: clockOf(A, 5000) };
    const other = { meta: {}, clock: clockOf(B, 5000) };
    stamp(dev.meta, toRecords(dev.user), dev.clock);
    stamp(other.meta, toRecords(remote), other.clock);
    const distant = { ...toRecordMap(other.meta, toRecords(remote)), 'future/z': live(t(1, 0, B), 'plus tard') };
    dev.clock.recv(Object.values(distant).map((r) => r.t).sort().at(-1));
    const merged = merge(toRecordMap(dev.meta, toRecords(dev.user)), distant);
    dev.user = fromRecords(liveValues(merged));
    dev.meta = metaOf(merged);
    assert.deepEqual(stamp(dev.meta, toRecords(dev.user), dev.clock), [], 'aucun écho');
    assert.deepEqual(toRecords(dev.user).get('profile'), toRecords(remote).get('profile'), 'le distant (plus récent) a été appliqué');
  }
});

test('§ 4.1 : rejeu de la simulation (3 appareils, 400 pas) sur 300 graines et deux profils de décalage : 0 violation causale, 300 convergences sur 300', () => {
  for (const [name, offsets] of Object.entries(OFFSETS)) {
    const total = { converged: 0, oracle: 0, violations: 0, modifications: 0, conflicts: 0 };
    for (let seed = 1; seed <= 300; seed += 1) {
      const r = simulate(seed, offsets);
      for (const k of Object.keys(total)) total[k] += Number(r[k]);
    }
    assert.equal(total.violations, 0, `${name} : violations causales`);
    assert.equal(total.converged, 300, `${name} : convergences`);
    assert.equal(total.oracle, 300, `${name} : plus grand horodatage conservé pour chaque clé`);
    assert.ok(total.modifications > 50_000 && total.conflicts > 0, `${name} : la simulation exerce des modifications et des conflits`);
  }
  assert.deepEqual(simulate(7, OFFSETS.extreme), simulate(7, OFFSETS.extreme), 'rejeu déterministe');
});

test('§ 4.1 : le même rejeu avec l\'horloge murale simple viole la causalité (le contrôle est sensible)', () => {
  let violations = 0;
  for (let seed = 1; seed <= 50; seed += 1) violations += simulate(seed, OFFSETS.extreme, { naive: true }).violations;
  assert.ok(violations > 1000, `${violations} violations avec l'horloge murale simple`);
});
