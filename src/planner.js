// src/planner.js — façade du planificateur de semaine : le code vit dans src/planner/ (index et ordre des dépendances : src/planner/README.md).
// Aucune logique ici ; les importeurs (store, composants, tests) gardent ce chemin. Réexports nommés : les helpers internes de src/planner/ restent privés.
export { mixSeed, mulberry32 } from './planner/rng.js';
export { activeOf, completionSlots, flagsOf, foodIdsOf, hasMilkCocoa, isLegume, isOffal, isSalmon, milkCocoaAllowed, optionalSlots, PLAN_VERSION, slotOrder, slotsFor, withPlanMonth } from './planner/rules.js';
export { varietyBudget } from './planner/variety.js';
export { cheatKcalOf, clampAdjust, clampAdjustWith, dayTarget, planBalance, planBudgets } from './planner/budget.js';
export { cheatGap } from './planner/cheat-day.js';
export { tuneDay, tuneOpts } from './planner/tune.js';
export { carryAdjust, generateWeek, regenerateDay, setDayActive, setDayCheat } from './planner/generate.js';
export { realignedDayAdjust, removeMealAt, replacePlanMeal, restoreMealAt } from './planner/plan-edit.js';
export { replacePlanMealAt, swapCandidates, swapIssues } from './planner/swap-plan.js';
export { applyBulk } from './planner/bulk-plan.js';
export { viewPlan } from './planner/view.js';
export { auditPlan } from './planner/audit.js';
export { RECIPE_GROUP, shopQty, shoppingCountLabel, shoppingList, shoppingToText } from './planner/shopping.js';
export { foodUsage } from './planner/usage.js';
export { sanitizePlan } from './planner/sanitize.js';
