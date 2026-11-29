// src/planner.js — façade du planificateur de semaine : le code vit dans src/planner/ (index et ordre des dépendances : src/planner/README.md).
// Aucune logique ici ; les importeurs (store, composants, tests) gardent ce chemin. Réexports nommés : les helpers internes de src/planner/ restent privés.
export { mixSeed, mulberry32 } from './planner/rng.js';
export { contextsFor, dayTypeOf, flagsOf, foodIdsOf, hasMilkCocoa, isFixedType, isLegume, isOffal, isSalmon, milkCocoaAllowed, optionalSlots, PLAN_VERSION, slotsFor, withPlanMonth } from './planner/rules.js';
export { varietyBudget } from './planner/variety.js';
export { clampAdjust, clampAdjustWith, planBudgets } from './planner/budget.js';
export { tuneDay, tuneOpts } from './planner/tune.js';
export { carryAdjust, generateWeek, regenerateDay, setDayType } from './planner/generate.js';
export { realignedDayAdjust, removeMealAt, replacePlanMeal, restoreMealAt } from './planner/plan-edit.js';
export { replacePlanMealAt, swapCandidates, swapIssues } from './planner/swap-plan.js';
export { referenceKcal, viewPlan, weekTypes } from './planner/view.js';
export { auditPlan } from './planner/audit.js';
export { RECIPE_GROUP, shoppingList, shoppingToText } from './planner/shopping.js';
export { sanitizePlan } from './planner/sanitize.js';
