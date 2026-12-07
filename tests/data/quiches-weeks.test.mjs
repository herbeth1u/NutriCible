// tests/data/quiches-weeks.test.mjs : 500 semaines (4 niveaux de calories actives × 125 graines), un seul fichier : l'assertion finale porte sur la part de chaque quiche dans les 500 semaines.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { setup, week, partsIn } from './quiches-helpers.mjs';

test('500 semaines : chaque quiche présente 0 ou 3 fois, sur 3 jours distincts et un même créneau ; aucune quiche au-delà de 40 % des paquets', async () => {
  const { ctx } = await setup();
  const per = {};
  let packs = 0;
  for (const active of [400, 700, 1000, 1400]) {
    for (let seed = 1; seed <= 125; seed += 1) {
      for (const [id, list] of Object.entries(partsIn(P.generateWeek(ctx, { seed, days: week(active) })))) {
        assert.equal(list.length, 3, `${id}, graine ${seed}, ${active} kcal`);
        assert.equal(new Set(list.map((x) => x.day)).size, 3, 'jours distincts');
        assert.deepEqual([...new Set(list.map((x) => x.slot))], ['Dîner']);
        per[id] = (per[id] ?? 0) + 1;
        packs += 1;
      }
    }
  }
  assert.ok(packs >= 30, `des paquets de quiche sont tirés (${packs})`);
  for (const [id, n] of Object.entries(per)) assert.ok(n / packs <= 0.4, `${id} : ${n} paquets sur ${packs}`);
});
