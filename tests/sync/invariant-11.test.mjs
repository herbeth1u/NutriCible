// tests/sync/invariant-11.test.mjs — invariant 11 sur des couples (local, distant) tirés à graine fixe : aucune perte à la première connexion, résultat idempotent et indépendant de l'ordre.
import test from 'node:test';
import assert from 'node:assert/strict';
import { canonical as stringify } from '../../src/sync/records.js';
import { randomPair, shuffled, run, localClock, isDefaultWord, mulberry32 } from './connect-helpers.mjs';

const DRAWS = 500;
const isSingleton = (k) => ['profile', 'week', 'day', 'plan'].includes(k);
const live = (r) => Boolean(r) && !r.x;
const sameValue = (a, b) => stringify(a.v) === stringify(b.v);
const go = (local, remote) => run(local, remote, { clock: localClock(), isDef: isDefaultWord });

test(`invariant 11 (${DRAWS} couples) : chaque clé seulement locale survit, chaque valeur locale écrasée est signalée`, () => {
  const rand = mulberry32(11);
  for (let i = 0; i < DRAWS; i += 1) {
    const { local, remote } = randomPair(rand);
    const r = go(local, remote);
    for (const [key, l] of Object.entries(local)) {
      const rr = remote?.[key];
      const carries = live(l) && !(isSingleton(key) && isDefaultWord(key, l.v)); // un singleton local par défaut ne porte aucune information
      const lost = rr && carries && (rr.x || (!sameValue(l, rr) && !(isSingleton(key) && isDefaultWord(key, rr.v))));
      if (!rr) assert.ok(r.records[key] && sameValue(r.records[key], l), `tirage ${i} : ${key} (seulement local) doit survivre`);
      else if (lost) assert.ok(r.report.replacedKeys.includes(key), `tirage ${i} : ${key} écrasé doit être signalé`);
      if (rr && isSingleton(key) && isDefaultWord(key, rr.v) && !isDefaultWord(key, l.v)) assert.ok(sameValue(r.records[key], l), `tirage ${i} : ${key} renseigné localement survit à un singleton distant par défaut`);
    }
    for (const key of r.report.replacedKeys) assert.ok(local[key] && live(local[key]), `tirage ${i} : ${key} signalé mais pas vivant en local`);
  }
});

test(`invariant 11 (${DRAWS} couples) : appliquer deux fois la réconciliation ne change rien`, () => {
  const rand = mulberry32(12);
  for (let i = 0; i < DRAWS; i += 1) {
    const { local, remote } = randomPair(rand);
    const first = go(local, remote);
    const second = go(first.records, first.records);
    assert.deepEqual(second.toApply, {}, `tirage ${i}`);
    assert.deepEqual(second.records, first.records, `tirage ${i}`);
    assert.deepEqual(second.report.replacedKeys, [], `tirage ${i}`);
    assert.equal(second.pushNeeded, false, `tirage ${i}`);
  }
});

test(`invariant 11 (${DRAWS} couples) : le résultat ne dépend pas de l'ordre d'énumération des clés`, () => {
  const rand = mulberry32(13);
  for (let i = 0; i < DRAWS; i += 1) {
    const { local, remote } = randomPair(rand);
    const a = go(local, remote);
    const b = go(shuffled(local, rand), remote && shuffled(remote, rand));
    assert.equal(stringify(Object.fromEntries(Object.entries(b.records).sort())), stringify(Object.fromEntries(Object.entries(a.records).sort())), `tirage ${i}`);
    assert.deepEqual(b.report, a.report, `tirage ${i}`);
    assert.equal(b.pushNeeded, a.pushNeeded);
  }
});

test('invariant 11 : les horodatages locaux ne sortent jamais en retard sur le dépôt pour une clé envoyée', () => {
  const rand = mulberry32(14);
  for (let i = 0; i < DRAWS; i += 1) {
    const { local, remote } = randomPair(rand);
    const r = go(local, remote);
    for (const [key, rec] of Object.entries(r.records)) if (remote?.[key] && sameValue(rec, local[key] ?? { v: null }) && rec !== remote[key]) assert.ok(rec.t > remote[key].t, `tirage ${i} : ${key}`);
  }
});
