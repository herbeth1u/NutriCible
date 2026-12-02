// src/store/plan.js — actions du planificateur : génération, remplacement, retrait, ajustements, annulation d'un niveau, passage dans « Ma journée ».
// Entrées : state.plan, le contexte et le planning lu (derived.js) ; les fonctions pures de src/planner.js ; loadDay (day.js du dossier).
// Sorties : generatePlan, regeneratePlanDay, setPlanDayActive, setPlanDayCheat, replaceInPlan, swapPlanMeal, removePlanMeal, restorePlanMeal, setPlanAdjust, setPlanDayAdjust, realignPlanDay, undoPlan, addPlanDayToMyDay, copyShoppingList, usageOf, applyBulkSubstitution, applyReplace, replaceLabel.

import { itemsFromPlanDay } from '../day.js';
import { uid } from '../backup.js';
import { bulkSwaps } from '../variants/bulk.js';
import { applyBulk, carryAdjust, clampAdjust, foodUsage, generateWeek, realignedDayAdjust, regenerateDay, removeMealAt, replacePlanMeal, replacePlanMealAt, restoreMealAt, setDayActive, setDayCheat, shoppingToText } from '../planner.js';
import { plain, state } from './state.js';
import { config, foodIdx, mealIdx, plannerCtx, planView, refreshClockMonth } from './derived.js';
import { saveMeal } from './meals.js';
import { closeAllDialogs, copyWithToast, toast } from './ui.js';
import { loadDay, replaceInDay } from './day.js';

// ------------------------------------------------------------------ planificateur de semaine
// Le planning ne stocke que des choix (graines, calories actives et cheat meal des jours, repas, repas retirés, ajustements) : tout le reste est dérivé (planView).
// Chaque modification lourde garde la version précédente en mémoire pour un « Annuler » d'un niveau ; les curseurs d'ajustement n'y passent pas.
const newSeed = () => Math.floor(Math.random() * 4294967296);
function commitPlan(next, label) {
  if (!next || next === state.plan) return false;
  state.planUndo = state.plan ? { plan: plain(state.plan), label } : null; // la première génération n'a rien à annuler
  state.plan = next;
  return true;
}
/**
 * Génère une nouvelle semaine. Les calories actives et cheat meals du planning actuel sont gardés, avec ses ajustements de portions (semaine et jours) ;
 * les repas retirés ne sont pas repris. `reset` revient à la semaine type et remet tous les ajustements à ×1.
 */
export function generatePlan({ reset = false } = {}) {
  refreshClockMonth(); // avant toute lecture de plannerCtx : sans forçage, la semaine est générée pour le mois réel
  if (!plannerCtx.value.config) return false;
  const days = state.plan && !reset ? state.plan.days.map((d) => ({ active: d.active, cheat: d.cheat })) : null;
  const next = generateWeek(plannerCtx.value, { seed: newSeed(), days });
  return commitPlan(reset ? next : carryAdjust(next, state.plan), reset ? 'retour à la semaine type' : 'nouvelle semaine');
}
export const regeneratePlanDay = (index) => commitPlan(state.plan && regenerateDay(plannerCtx.value, state.plan, index, { seed: newSeed() }), `régénération du ${state.plan?.days[index]?.label ?? 'jour'}`.toLowerCase());
/** Change les calories actives d'un jour du planning : ses repas sont gardés tant que c'est possible, sinon il est regénéré (libellé d'annulation : « changement des calories actives du lundi »). */
export const setPlanDayActive = (index, active) => commitPlan(state.plan && setDayActive(plannerCtx.value, state.plan, index, active, { seed: newSeed() }), `changement des calories actives du ${state.plan?.days[index]?.label ?? 'jour'}`.toLowerCase());
/** Coche ou décoche le cheat meal d'un jour du planning et le regénère (libellé d'annulation : « cheat meal du lundi »). */
export const setPlanDayCheat = (index, cheat) => commitPlan(state.plan && setDayCheat(plannerCtx.value, state.plan, index, cheat, { seed: newSeed() }), `cheat meal du ${state.plan?.days[index]?.label ?? 'jour'}`.toLowerCase());
/** Remplace un repas du planning par une variante (même créneau). */
export function replaceInPlan(dayIndex, fromMealId, toMealId) {
  const m = mealIdx.value.get(toMealId);
  if (!state.plan || !m || m.incomplete) return false;
  const next = replacePlanMeal(state.plan, dayIndex, fromMealId, toMealId);
  return next !== state.plan && commitPlan(next, 'remplacement d\'un repas');
}
/**
 * Remplace le repas n° `mealIndex` d'un jour par `toMealId`, en gardant son créneau (par rang, pas par identifiant). Les repas retirés et
 * les ajustements sont conservés ; le facteur du jour est recalculé comme d'habitude. « Annuler » revient en arrière d'un niveau.
 */
export function swapPlanMeal(dayIndex, mealIndex, toMealId) {
  const day = state.plan?.days[dayIndex];
  const from = day?.meals[mealIndex];
  const to = mealIdx.value.get(toMealId);
  if (!from || !to || to.incomplete) return false;
  const fromName = mealIdx.value.get(from[1])?.name;
  if (!commitPlan(replacePlanMealAt(state.plan, dayIndex, mealIndex, toMealId), 'remplacement d\'un repas')) return false;
  toast(`« ${to.name} » remplace ${fromName ? `« ${fromName} »` : 'un repas introuvable'} le ${day.label.toLowerCase()}.`);
  return true;
}
/** Retire un repas d'un jour (n° `mealIndex` parmi ses repas) : il reste compté pour le facteur et le budget du jour, mais plus dans les apports. */
export const removePlanMeal = (dayIndex, mealIndex) => !!state.plan && commitPlan(removeMealAt(state.plan, dayIndex, mealIndex), 'retrait d\'un repas');
/** Rétablit un repas retiré (n° `removedIndex` parmi les repas retirés du jour), à sa place dans l'ordre des créneaux. */
export const restorePlanMeal = (dayIndex, removedIndex) => !!state.plan && commitPlan(restoreMealAt(plannerCtx.value, state.plan, dayIndex, removedIndex), 'rétablissement d\'un repas');
/**
 * Ajustements de portions : le curseur de la semaine et ceux des jours modifient le planning SANS passer par `commitPlan`
 * (chaque cran effacerait sinon l'annulation d'une régénération). Valeurs bornées par config.planner.adjust ; enregistrées comme le reste du planning.
 */
export function setPlanAdjust(v) {
  if (!state.plan) return false;
  state.plan.adjust = clampAdjust(config.value, 'week', v);
  return true;
}
export function setPlanDayAdjust(index, v) {
  const day = state.plan?.days[index];
  if (!day) return false;
  day.adjust = clampAdjust(config.value, 'day', v);
  return true;
}
/** Règle l'ajustement du jour pour que ses apports rejoignent sa cible (budget × ajustement de la semaine). */
export function realignPlanDay(index) {
  if (!state.plan?.days[index]) return false;
  return setPlanDayAdjust(index, realignedDayAdjust(plannerCtx.value, state.plan, index));
}
/** Annule la dernière modification du planning (un seul niveau). */
export function undoPlan() {
  if (!state.planUndo) return false;
  state.plan = state.planUndo.plan;
  state.planUndo = null;
  return true;
}
/** Met un jour du planning dans « Ma journée » (calories actives, cheat meal, repas et facteur de portion du jour) : remplace son contenu. */
export function addPlanDayToMyDay(index) {
  const d = planView.value?.days[index];
  const items = d ? itemsFromPlanDay(d) : [];
  if (!items.length) return false;
  loadDay({ active: d.active, cheat: d.cheat, items }, d.factor); // les retouches valides du jour suivent chaque repas : mêmes totaux que le planning
  return true;
}
export const copyShoppingList = () => planView.value && copyWithToast(shoppingToText(planView.value.shopping), 'Liste de courses copiée.');
/** Repas de la semaine qui contiennent l'aliment `foodId` (modale « Où est-il ? ») : dérivé du planning lu, donc à jour après un remplacement, un retrait ou « Annuler » ; liste vide sans planning. */
export const usageOf = (foodId) => foodUsage(planView.value?.days ?? [], foodId);

const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
/**
 * Substitution en masse (aperçu validé) : crée un repas perso par variante cochée sans repas identique (`reuseId`), puis remplace dans le planning
 * chaque occurrence du repas d'origine par sa variante. UN seul niveau d'annulation (« substitution de riz complet »). Rien n'est créé si rien ne change
 * (aucune case cochée, aucune occurrence qui porte encore le repas attendu). `variants` : lignes de `bulkPreview` (nom, préparation et note éventuellement modifiés).
 * Les noms ont été contrôlés par `bulkIssues` ; les boîtes se ferment et un toast résume.
 */
export function applyBulkSubstitution(foodId, variants) {
  if (!state.plan) return false;
  const chosen = variants.filter((v) => v.checked && v.status !== 'impossible');
  const ids = new Map(chosen.filter((v) => !v.reuseId).map((v) => [v.key, uid('meal')]));
  const swaps = bulkSwaps(chosen, (v) => v.reuseId ?? ids.get(v.key));
  const next = applyBulk(plannerCtx.value, state.plan, swaps);
  if (next === state.plan) return false;
  const created = chosen.filter((v) => !v.reuseId);
  for (const v of created) saveMeal({ ...v.draft, id: ids.get(v.key), name: v.draft.name.trim() });
  const replaced = next.days.reduce((n, d, i) => n + d.meals.filter((m, k) => m[1] !== state.plan.days[i].meals[k]?.[1]).length, 0);
  commitPlan(next, `substitution de ${(foodIdx.value.get(foodId)?.name ?? 'l\'aliment').toLowerCase()}`);
  closeAllDialogs();
  toast(`${created.length ? plural(created.length, 'variante enregistrée', 'variantes enregistrées') : 'Aucune variante créée'}, ${plural(replaced, 'repas remplacé', 'repas remplacés')} dans le planning. Annuler (en-tête du Planificateur) défait le remplacement.`);
  return true;
}

// Où va une variante (« Ma journée » ou planning) : ici et non dans day.js, car applyReplace appelle replaceInPlan (plan.js importe day.js, jamais l'inverse).
/**
 * Met la variante à la place du repas là où la substitution a été lancée :
 * `replace` = { where: 'day', index, mealId } (« Ma journée ») ou { where: 'plan', day, mealId } (planificateur).
 */
export function applyReplace(replace, toMealId) {
  if (replace?.where === 'day') return replaceInDay(replace.index, replace.mealId, toMealId);
  if (replace?.where === 'plan') return replaceInPlan(replace.day, replace.mealId, toMealId);
  return false;
}
/** Où la variante est mise, pour les messages (« dans Ma journée », « dans le planning »). */
export const replaceLabel = (replace) => (replace?.where === 'plan' ? 'le planning' : 'Ma journée');
