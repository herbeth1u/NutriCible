// tests/planner/optional-slots-helpers.mjs : profils fictifs, graines et outils communs des tests des créneaux optionnels (optional-slots*.test.mjs).
import * as P from '../../src/planner.js';
import { DAYS, FICTIVE, FICTIVE_F, uniformDays } from '../helpers.mjs';

export const PROFILES = {
  homme: FICTIVE,
  femme: FICTIVE_F,
  léger: { ...FICTIVE_F, weightKg: 52, heightCm: 160 },
  lourd: { ...FICTIVE, weightKg: 95, heightCm: 190, age: 25 },
  aucun: null,
};
export const SEEDS = Array.from({ length: 30 }, (_, i) => i * 7919 + 1);
export const COLLATION = 'Collation';
export const EFFORT = "Pendant l'effort";
export const slotsOfDay = (day) => day.meals.map(([slot]) => slot);
export const sorted = (list) => [...list].sort();
/** Semaine dont les 7 jours sont identiques (échantillon large d'un niveau de calories actives) : `type` est une clé de DAYS. */
export const uniform = (ctx, seed, type) => P.generateWeek(ctx, { seed, days: uniformDays(DAYS[type]) });
export const withPlanner = (ctx, patch) => ({ ...ctx, config: { ...ctx.config, planner: { ...ctx.config.planner, ...patch } } });
/** Part des jours (types uniformes, deux profils) où `slot` est présent. */
export function presence(ctx, type, slot, seeds = SEEDS) {
  let n = 0;
  let on = 0;
  for (const seed of seeds) for (const d of uniform(ctx, seed, type).days) { n += 1; if (slotsOfDay(d).includes(slot)) on += 1; }
  return on / n;
}
export const MANDATORY_GROUPS = [['homme', 'femme'], ['léger', 'lourd'], ['aucun']]; // chaque groupe a son fichier (optional-slots-mandatory-N), pour tourner en parallèle

