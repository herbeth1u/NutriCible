// tests/helpers.mjs — utilitaires partagés (ce fichier n'est pas un test).
// ATTENTION : les tests utilisent exclusivement des profils FICTIFS.
import { loadData } from '../scripts/validate-data.mjs';
import { buildFoodIndex, profileStatus, resolveMeal } from '../src/calc.js';
import { effectiveWeek } from '../src/week.js';

/** Profil fictif (aucune personne réelle). */
export const FICTIVE = { sex: 'M', age: 30, heightCm: 180, weightKg: 75, weightMinKg: null, weightMaxKg: null, restingKcal: null, activeShortcuts: [null, null, null, null] };
export const FICTIVE_F = { sex: 'F', age: 40, heightCm: 165, weightKg: 60, weightMinKg: null, weightMaxKg: null, restingKcal: null, activeShortcuts: [null, null, null, null] };
/** Deux variantes fictives, sans valeur « au repos » saisie (repos = métabolisme de base × 1,2) : léger (52 kg) et lourd (95 kg). */
export const FICTIVE_LEGER = { sex: 'F', age: 40, heightCm: 160, weightKg: 52, weightMinKg: null, weightMaxKg: null, restingKcal: null, activeShortcuts: [null, null, null, null] };
export const FICTIVE_LOURD = { sex: 'M', age: 25, heightCm: 190, weightKg: 95, weightMinKg: null, weightMaxKg: null, restingKcal: null, activeShortcuts: [null, null, null, null] };

/** Informations de budget (lot 3) : le bonus de la veille d'une grosse sortie et sa reprise, affichés par le planificateur sans être une règle non tenue. */
export const BUDGET_INFO = ['bonus', 'bonus-take'];
/** Avertissements d'un planning hors « macro-week » (manque de macros, toujours affiché) et hors informations de budget : ce sont les règles alimentaires. */
export const rulesWarnings = (view) => view.warnings.filter((x) => x.code !== 'macro-week' && !BUDGET_INFO.includes(x.code));

export const near = (assert, a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

/** Données réelles du projet, résolues avec la fonction de calcul unique. */
export async function world(overrides = {}) {
  const d = await loadData();
  const internal = d.internal.ingredients;
  const foodIdx = buildFoodIndex({ foods: d.foods.foods, internal, ...overrides });
  const internalIdx = new Map(internal.map((i) => [i.id, i]));
  const ctx = { foodIdx, internalIdx, config: d.config, repl: overrides.repl };
  const meals = d.meals.meals.map((m) => resolveMeal({ ...m, origin: 'recueil' }, ctx));
  return { ...d, internal, foodIdx, internalIdx, ctx, meals, mealIdx: new Map(meals.map((m) => [m.id, m])) };
}

/** Contexte du planificateur (profil fictif ; `profile: null` = profil vide, sans budget). `meals` : repas à utiliser à la place de ceux du recueil. `week` : semaine type de data/days.json. */
export function plannerCtx(w, profile = FICTIVE, { meals = w.meals } = {}) {
  return { meals, mealIdx: new Map(meals.map((m) => [m.id, m])), config: w.config, profile: profile && profileStatus(profile).complete ? profile : null, week: effectiveWeek(w.days.week, null), month: null };
}

/** Même contexte, retouche des quantités active (`true`) ou désactivée (`false`, comportement d'avant le lot) ; `null` retire le bloc `planner.tune`. */
export function tuneCtx(ctx, enabled = true) {
  const { tune, ...planner } = ctx.config.planner;
  return { ...ctx, config: { ...ctx.config, planner: enabled === null ? planner : { ...planner, tune: { ...tune, enabled } } } };
}

/** Jours { active, cheat } types pour les tests du planificateur (valeurs figées, indépendantes de data/). */
export const DAYS = { repos: { active: 0, cheat: false }, courte: { active: 375, cheat: false }, moyenne: { active: 1125, cheat: false }, longue: { active: 1500, cheat: false }, cheat: { active: 375, cheat: true } };
/** Les 7 jours identiques : `day` (un élément de DAYS ou { active, cheat }). */
export const uniformDays = (day) => Array(7).fill(day);
