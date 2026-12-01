// src/store/day.js — actions de « Ma journée » : ajout, retrait, remplacement, facteurs, chargement d'une journée.
// Entrées : state.day et les repas résolus (derived.js) ; le modèle pur de src/day.js.
// Sorties : addToDay, removeFromDay, replaceInDay, setDayFactor, releaseDayFactor, setDayGlobal, clearDay, loadDay, setMyDayActive, setMyDayCheat.

import { clampFactor, readActive, readActiveInput, withGlobal, withMeal, withOwn, withoutOwn } from '../day.js';
import { state } from './state.js';
import { mealIdx } from './derived.js';

// ------------------------------------------------------------------ « Ma journée »
// Le dernier changement l'emporte (voir src/day.js) : un facteur réglé sur un repas lui est propre ;
// le curseur global remet tous les repas sur ce facteur.
export function addToDay(mealId, factor = 1) {
  const m = mealIdx.value.get(mealId);
  if (!m || m.incomplete) return false;
  state.day.items.push({ meal: mealId, base: factor });
  return true;
}
export const removeFromDay = (index) => { state.day.items.splice(index, 1); };
/**
 * Remplace le repas d'une ligne de « Ma journée » (variante), avec le même facteur. La ligne est retrouvée par son
 * indice, ou à défaut par le repas d'origine ; sans correspondance (ou repas incomplet), rien ne change.
 */
export function replaceInDay(index, fromMealId, toMealId) {
  const m = mealIdx.value.get(toMealId);
  if (!m || m.incomplete) return false;
  const i = state.day.items[index]?.meal === fromMealId ? index : state.day.items.findIndex((it) => it.meal === fromMealId);
  if (i < 0) return false;
  Object.assign(state.day, withMeal(state.day, i, toMealId));
  return true;
}
export const setDayFactor = (index, factor) => { if (Number.isFinite(+factor) && +factor > 0) Object.assign(state.day, withOwn(state.day, index, factor)); };
export const releaseDayFactor = (index) => { Object.assign(state.day, withoutOwn(state.day, index)); };
export const setDayGlobal = (g) => { Object.assign(state.day, withGlobal(state.day, g)); };
export const clearDay = () => { state.day.items = []; state.day.global = 1; };
/** Calories actives de « Ma journée » (total Garmin du jour) : entier borné à 0 … activity.max ; vide, négatif ou non numérique : 0. */
export const setMyDayActive = (v) => { state.day.active = readActiveInput(v, state.base.config?.activity?.max); };
/** Case cheat meal de « Ma journée » : la demande du jour devient max(cheat.kcal, dépense). */
export const setMyDayCheat = (v) => { state.day.cheat = v === true; };

/**
 * Charge une journée dans « Ma journée » : calories actives et cheat meal du jour, items [idRepas, facteur de départ, retouches?], facteur global = `factor`. Un repas introuvable ou
 * incomplet est ignoré ; les retouches [ligne, idAliment, grammes] sont recopiées dans l'item (clé absente sans retouche).
 */
export function loadDay(day, factor = 1) {
  state.day.active = readActive(day.active, state.base.config?.activity?.max);
  state.day.cheat = day.cheat === true;
  state.day.global = clampFactor(factor);
  state.day.items = day.items.filter(([id]) => mealIdx.value.get(id) && !mealIdx.value.get(id).incomplete).map(([meal, f, tweaks]) => (tweaks?.length ? { meal, base: f, tweaks: tweaks.map((t) => [...t]) } : { meal, base: f }));
  state.ui.dayOpen = true;
}
