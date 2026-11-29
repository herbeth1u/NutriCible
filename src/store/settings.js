// src/store/settings.js — réglages de l'utilisateur : profil, semaine type, mois forcé du Planificateur.
// Entrées : state.user (profil, semaine type), state.ui.month ; la semaine effective (derived.js).
// Sorties : saveProfile, setWeekDay, resetWeek, setMonth.

import * as C from '../calc.js';
import { sanitizeMonth } from '../prefs.js';
import { normalizeUserWeek } from '../week.js';
import { state } from './state.js';
import { week } from './derived.js';
import { toast } from './ui.js';

// ------------------------------------------------------------------ profil
export function saveProfile(p) { state.user.profile = { ...C.emptyProfile(), ...p }; }

/** Force un mois (1–12) ; `null` (ou toute valeur invalide) supprime le forçage : le Planificateur relit alors l'horloge. Ne touche jamais au planning. */
export const setMonth = (m) => { state.ui.month = sanitizeMonth(m); };

// ------------------------------------------------------------------ semaine type (Cibles et hypothèses)
// state.user.week : null (semaine d'origine) ou 7 identifiants de journées types. Le planning existant n'est jamais modifié :
// la semaine type sert aux prochaines générations et au bouton « Semaine type » du planificateur.
const dayIds = () => state.base.days.map((d) => d.id);
/** Choisit la journée type d'un jour (0 = lundi). Enregistré tout de suite ; `null` si le résultat est la semaine d'origine. */
export function setWeekDay(index, dayId) {
  if (!Number.isInteger(index) || index < 0 || index >= state.base.week.length || !dayIds().includes(dayId)) return false;
  const next = week.value.map((w) => w.day);
  if (next[index] === dayId) return false;
  next[index] = dayId;
  state.user.week = normalizeUserWeek(state.base.week, next, dayIds());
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
