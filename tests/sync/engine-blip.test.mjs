// tests/sync/engine-blip.test.mjs — coupure réseau courte : un `online` arrivé moins de 2 s après le dernier cycle ne doit pas laisser le moteur en `offline` (§ 5.3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDevice, mealCopy } from './engine-helpers.mjs';
import { fictiveUser } from './fixtures.mjs';

for (const gap of [0, 100, 300, 1_000]) {
  test(`coupure courte, retour du réseau ${gap} ms après le cycle hors ligne : le moteur reprend en moins de 2 s et envoie`, async () => {
    const d = createDevice({ user: fictiveUser(3, 2) });
    d.engine.start();
    await d.timers.advance(10);
    d.env.goOffline();
    d.port.edit((u) => u.meals.push(mealCopy(u, 'perso-x', 'Repas X')));
    d.engine.notifyChange();
    await d.timers.advance(1_600 + gap);
    assert.equal(d.engine.getStatus().status, 'offline');
    d.env.goOnline();
    await d.timers.advance(2_500);
    const st = d.engine.getStatus();
    assert.equal(st.status, 'idle');
    assert.equal(st.dirty, false);
    assert.equal(d.log.filter((c) => c.op === 'push').length, 2, 'création initiale puis modification');
  });
}
