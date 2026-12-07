// tests/planner/batch-reference.test.mjs : sans plat en plusieurs fois au recueil, 150 semaines identiques à celles d'avant les paquets de parts (empreinte).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as P from '../../src/planner.js';
import { plannerCtx, referenceWorld, world } from '../helpers.mjs';
import { withBatch } from './batch-helpers.mjs';

/** Empreinte (sha256, 16 premiers caractères) de `generateWeek` sur 150 graines, recueil de référence, profil fictif, semaine type : relevée avant que le tirage pose des paquets de parts. */
const REFERENCE_DIGEST = '2ff9cc51e9e6a907';

/** Empreinte d'une série de semaines. */
const digest = (plans) => createHash('sha256').update(JSON.stringify(plans)).digest('hex').slice(0, 16);

test('plats ordinaires, 150 semaines : mêmes plannings qu\'avant les paquets de parts, avec maxPerWeek: 0 comme par défaut (recueil de référence)', async () => {
  const w = await referenceWorld();
  const run = (world) => digest(Array.from({ length: 150 }, (_, i) => P.generateWeek(plannerCtx(world), { seed: i + 1 })));
  const off = run(withBatch(w, { maxPerWeek: 0 }));
  assert.equal(off, run(w), 'sans plat en plusieurs fois au recueil, le réglage par défaut ne change rien');
  assert.equal(off, REFERENCE_DIGEST, 'empreinte relevée avant que le tirage pose des paquets de parts');
});
