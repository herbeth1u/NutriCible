// tests/planner/optional-slots.test.mjs : créneaux optionnels du planificateur (liste, marge, ordre de priorité, sans profil) ; la présence est dans optional-slots-presence, les créneaux obligatoires dans optional-slots-mandatory-N.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/planner.js';
import { FICTIVE_F, plannerCtx, world } from '../helpers.mjs';
import { PROFILES, COLLATION, EFFORT, sorted, withPlanner, presence, MANDATORY_GROUPS } from './optional-slots-helpers.mjs';

test('optionalSlots : collation partout, effort seulement sous requiredFrom (375 kcal actives), jamais un jour de cheat meal', async () => {
  const w = await world();
  const ctx = plannerCtx(w);
  const of = (active, cheat = false) => sorted(P.optionalSlots(ctx, { active, cheat }));
  assert.deepEqual(of(375), sorted([COLLATION, EFFORT]), '375 kcal actives : effort optionnel');
  for (const a of [0, 1125, 1500]) assert.deepEqual(of(a), [COLLATION], `${a} kcal actives : effort et récupération, quand ils existent, sont obligatoires`);
  for (const a of [0, 375, 1500]) assert.deepEqual(of(a, true), [], `${a} kcal actives, cheat meal`);
});

test('priorité : le créneau décidé en dernier est omis plus souvent que s\'il était décidé en premier', async () => {
  const w = await world();
  const ctx = plannerCtx(w, FICTIVE_F);
  const { priority } = ctx.config.planner.optionalLast;
  const opposite = withPlanner(ctx, { optionalLast: { ...ctx.config.planner.optionalLast, priority: [...priority].reverse() } });
  const first = priority[0];
  const last = priority[priority.length - 1];
  assert.ok(presence(ctx, 'courte', first) > presence(opposite, 'courte', first), `« ${first} », décidé en premier, a plus de marge`);
  assert.ok(presence(ctx, 'courte', last) < presence(opposite, 'courte', last), `« ${last} », décidé en dernier, a moins de marge`);
});

test('sans profil : la marge se calcule sur fallbackRestKcal + calories actives, un repos générique plus bas borne davantage', async () => {
  const w = await world();
  const base = plannerCtx(w, null);
  assert.equal(base.profile, null);
  const small = withPlanner(base, { fallbackRestKcal: w.config.planner.fallbackRestKcal * 0.5 });
  const big = withPlanner(base, { fallbackRestKcal: w.config.planner.fallbackRestKcal * 2 });
  assert.ok(presence(small, 'courte', COLLATION) < presence(big, 'courte', COLLATION), 'moins de collations quand le repos générique est bas');
  assert.equal(presence(big, 'courte', COLLATION), 1, 'un repos générique très haut laisse toute la marge');
});

test('les groupes de profils des fichiers optional-slots-mandatory-N couvrent exactement les profils testés, sans recouvrement', () => {
  assert.deepEqual(MANDATORY_GROUPS.flat().sort(), Object.keys(PROFILES).sort());
});
