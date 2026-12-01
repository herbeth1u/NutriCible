// src/store/settings.js — réglages de l'utilisateur : profil, semaine type, mois forcé du Planificateur.
// Entrées : state.user (profil, semaine type), state.ui.month ; la semaine effective (derived.js).
// Sorties : saveProfile, setWeekDay, resetWeek, setMonth.

import * as C from '../calc.js';
import { sanitizeMonth } from '../prefs.js';
import { readActiveInput } from '../day.js';
import { normalizeUserWeek } from '../week.js';
import { state } from './state.js';
import { week } from './derived.js';
import { toast } from './ui.js';

// ------------------------------------------------------------------ profil
export function saveProfile(p) { state.user.profile = { ...C.emptyProfile(), ...p }; }

/** Force un mois (1–12) ; `null` (ou toute valeur invalide) supprime le forçage : le Planificateur relit alors l'horloge. Ne touche jamais au planning. */
export const setMonth = (m) => { state.ui.month = sanitizeMonth(m); };

// ------------------------------------------------------------------ semaine type (Cibles et hypothèses)
// state.user.week : null (semaine d'origine) ou 7 objets { active, cheat }. Le planning existant n'est jamais modifié :
// la semaine type sert aux prochaines générations et au bouton « Semaine type » du planificateur.
const activeMax = () => state.base.config?.activity?.max;
/**
 * Règle les calories actives et/ou le cheat meal d'un jour de la semaine type (0 = lundi) : `{ active?, cheat? }`. Valeurs ramenées à des entiers de
 * 0 à `activity.max` et à un booléen. Enregistré tout de suite ; `null` si le résultat est la semaine d'origine ; renvoie faux si rien ne change.
 */
export function setWeekDay(index, patch) {
  if (!Number.isInteger(index) || index < 0 || index >= state.base.week.length || patch === null || typeof patch !== 'object') return false;
  const next = week.value.map(({ active, cheat }) => ({ active, cheat }));
  const before = JSON.stringify(next[index]);
  if ('active' in patch) next[index].active = readActiveInput(patch.active, activeMax());
  if ('cheat' in patch) next[index].cheat = patch.cheat === true;
  if (JSON.stringify(next[index]) === before) return false;
  state.user.week = normalizeUserWeek(state.base.week, next, { activeMax: activeMax() });
  toast('Semaine type enregistrée : le Planificateur l\'utilisera pour « Semaine type » et pour les nouvelles semaines.');
  return true;
}
/** Rétablit la semaine type d'origine (data/days.json). */
export function resetWeek() {
  if (state.user.week === null) return false;
  state.user.week = null;
  toast('Semaine type d\'origine rétablie.');
  return true;
}
