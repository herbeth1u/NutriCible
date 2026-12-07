// src/store.js — façade du store : le code vit dans src/store/ (index et ordre des dépendances : src/store/README.md).
// Aucune logique ici ; les composants (`import * as S from '../store.js'`) et les tests gardent ce chemin. Réexports nommés : les helpers internes de src/store/ restent privés.
// INVARIANTS (portés par les modules) : une seule fonction de calcul (calc.js) ; aucun total stocké ; clés de stockage préfixées « nutricible:v1: »
// (le domaine GitHub Pages est partagé entre dépôts) ; tout accès au stockage est protégé par try/catch (l'appli reste utilisable en mémoire).
export { state } from './store/state.js';
export { clockMonth, config, dayRows, dayTarget, dayTotals, deletedFoods, foodIdx, foods, foodTypes, internalIdx, mealDefs, mealIdx, meals, monthSelected, planMonthNote, plannerCtx, planView, profile, profileStatus, refreshClockMonth, resolveCtx, usage, week, weekCustom, weekPlan, weekTargets } from './store/derived.js';
export { closeAllDialogs, closeDialog, copyWithToast, cycleTheme, downloadFile, openDialog, pushDialog, replaceDialog, setTab, toast } from './store/ui.js';
export { resetWeek, saveProfile, setMonth, setWeekDay } from './store/settings.js';
export { deleteMeal, duplicateDraft, duplicateMeal, editMeal, findIdentical, mealNames, openMealSheet, saveMeal, startSubstitution, substitutionDraft } from './store/meals.js';
export { addFood, deleteFood, foodNames, mealsUsing, resetAllFoodEdits, resetFood, restoreFood, updateFood } from './store/foods.js';
export { addToDay, clearDay, releaseDayFactor, removeFromDay, replaceInDay, setDayFactor, setDayGlobal, setMyDayActive, setMyDayCheat } from './store/day.js';
export { addPlanDayToMyDay, applyBulkSubstitution, applyReplace, copyShoppingList, generatePlan, realignPlanDay, regeneratePlanDay, removePlanMeal, replaceLabel, restorePlanMeal, setPlanAdjust, setPlanDayActive, setPlanDayAdjust, setPlanDayCheat, swapPlanMeal, undoPlan, usageOf } from './store/plan.js';
export { confirmPlanAction, requestGenerate, requestRegenerateDay, requestReset } from './store/plan-confirm.js';
export { aiLines, aiPrompt, aiReply, bulkBadges, bulkIssues, bulkPreview, bulkTotal, formAiItem, variantsItems, variantsPrompt, variantsReply } from './store/variants.js';
export { applyImprove, dismissImproveUndo, improveItems, improvePreview, improveReply, improveUndo, undoImprove } from './store/improve.js';
export { startSync, stopSync, syncNow } from './store/sync.js';
export { historyAvailable, loadHistory, previewVersion, restoreVersion } from './store/sync-history.js';
export { connectSync, disconnectSync, restoreSyncCopy } from './store/sync-connect.js';
export { testSync } from './store/sync-test.js';
export { init } from './store/init.js';
