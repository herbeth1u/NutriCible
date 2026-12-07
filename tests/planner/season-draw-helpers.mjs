// tests/planner/season-draw-helpers.mjs : profils fictifs, graines et outils communs des tests de saison au tirage (season-draw*.test.mjs).
import { FICTIVE, FICTIVE_F } from '../helpers.mjs';

export const PROFILES = { homme: FICTIVE, femme: FICTIVE_F };
export const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 1);
export const SEEDS_PER_MONTH = 15; // 12 mois × 60 graines × 2 profils prennent 27 s : on garde 15 graines par mois (≈ 8 s) ; la mesure complète à 60 graines est dans la PR
export const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
export const July = 7;
export const January = 1;
export const mealIds = (plan) => plan.days.flatMap((d) => d.meals.map(([, id]) => id));
export const foodIdsOfMeal = (m) => m.lines.filter((l) => l.kind === 'food').map((l) => l.id);
export const warns = (view, code) => view.warnings.filter((x) => x.code === code);
