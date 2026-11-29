// src/store/meals.js — repas perso : noms, brouillons de duplication et de substitution, fiche repas, enregistrement et suppression.
// Entrées : state.user.meals, les repas résolus (derived.js) ; les boîtes de dialogue (ui.js).
// Sorties : mealNames, uniqueMealName, duplicateDraft, substitutionDraft, findIdentical, duplicateMeal, editMeal, openMealSheet, startSubstitution, saveMeal, deleteMeal.

import * as C from '../calc.js';
import { uid } from '../backup.js';
import { findIdenticalMeal, substituteItems, variantBase } from '../substitute.js';
import { state } from './state.js';
import { meals } from './derived.js';
import { pushDialog } from './ui.js';

// ------------------------------------------------------------------ repas perso
export const mealNames = (exceptId) => meals.value.filter((m) => m.id !== exceptId).map((m) => m.name);

export function uniqueMealName(base) {
  const taken = mealNames();
  let n = base;
  for (let i = 2; C.nameTaken(n, taken); i += 1) n = `${base} ${i}`;
  return n;
}

/** Brouillon de duplication : n'importe quel repas (recueil ou perso) devient un repas perso modifiable. */
export function duplicateDraft(m) {
  return {
    id: null, name: uniqueMealName(`${m.name} (copie)`), category: m.category, contexts: [...m.contexts], tags: [...m.manualTags],
    time: m.time, notes: m.notes, prep: m.prep, variant: m.variant,
    items: m.lines.filter((l) => l.kind === 'food').map((l) => [l.id, l.qty]),
    internal: m.lines.filter((l) => l.kind === 'internal').map((l) => [l.id, l.qty]),
  };
}

/** Brouillon de variante : le repas dupliqué, avec l'aliment de la ligne `foodIndex` (parmi les aliments) remplacé. */
export function substitutionDraft(m, foodIndex, foodId, qty) {
  const d = duplicateDraft(m);
  d.items = substituteItems(d.items, foodIndex, foodId, qty);
  d.name = uniqueMealName(`${variantBase(m.name)} (variante)`);
  return d;
}

/** Repas déjà présent (recueil ou perso) dont la composition est identique à celle du brouillon. */
export const findIdentical = (def) => findIdenticalMeal(def, meals.value);

// Actions de repas partagées par la carte, la fiche en popup et le planificateur. Elles s'empilent sur la boîte ouverte.
export const duplicateMeal = (m) => pushDialog('meal', { draft: duplicateDraft(m), mode: 'duplicate' });
export const editMeal = (m) => pushDialog('meal', { draft: { ...duplicateDraft(m), id: m.id, name: m.name }, mode: 'edit' });
/**
 * Fiche complète d'un repas en popup ; `dayIndex` = sa ligne dans « Ma journée » (portion, retrait, remplacement).
 * Hors « Ma journée » (planificateur) : `portion` = facteur à afficher, `replaceWhere` = où mettre une variante (voir `applyReplace`),
 * `planDay` et `slot` = le jour du planning et le créneau du repas (la fiche affiche alors le repas retouché de ce jour).
 */
export const openMealSheet = (mealId, dayIndex = null, { portion = null, replaceWhere = null, planDay = null, slot = null } = {}) => pushDialog('mealSheet', { mealId, dayIndex, portion, replaceWhere, planDay, slot });
/**
 * Ouvre le panneau de substitution pour l'aliment n° `foodIndex` (parmi les aliments, hors ingrédients internes) d'un repas.
 * `replace` : où mettre la variante à l'enregistrement (voir `applyReplace`), ou null pour seulement l'enregistrer.
 */
export const startSubstitution = (m, foodIndex, replace = null, factor = 1) => pushDialog('substitute', { mealId: m.id, foodIndex, replace, factor });

export function saveMeal(def) {
  const clean = { ...def, id: def.id ?? uid('meal'), items: def.items.map(([id, g]) => [id, +g]), internal: (def.internal ?? []).map(([id, g]) => [id, +g]) };
  const i = state.user.meals.findIndex((m) => m.id === clean.id);
  if (i >= 0) state.user.meals.splice(i, 1, clean); else state.user.meals.push(clean);
  return clean.id;
}

export function deleteMeal(id) {
  state.user.meals = state.user.meals.filter((m) => m.id !== id);
  state.day.items = state.day.items.filter((it) => it.meal !== id);
  if (state.user.replacements[id]) delete state.user.replacements[id];
}
