// src/store/backup.js — export et restauration d'une sauvegarde JSON (le format et la fusion sont dans src/backup.js).
// Entrées : state (user, day, plan), la sauvegarde lue, la stratégie de fusion.
// Sorties : exportBackup, restoreBackup (renvoie le bilan de la fusion).

import * as C from '../calc.js';
import { backupFileName, mergeBackup, serialize } from '../backup.js';
import { sanitizeDay } from '../day.js';
import { sanitizePlan } from '../planner.js';
import { normalizeUserWeek } from '../week.js';
import { plain, state } from './state.js';
import { downloadFile } from './ui.js';

// ------------------------------------------------------------------ sauvegarde et restauration
// Format 4 : la sauvegarde contient aussi « Ma journée », le planning (retouches de quantités comprises) et la semaine type choisie (voir src/backup.js).
const snapshot = () => ({ ...plain(state.user), day: plain(state.day), plan: plain(state.plan) });
export const exportBackup = () => downloadFile(backupFileName(), serialize(snapshot()), 'application/json');

export function restoreBackup(incoming, strategy) {
  const reserved = { foods: new Set(state.base.foods.map((f) => C.normalize(f.name))), meals: new Set(state.base.meals.map((m) => C.normalize(m.name))) };
  const { user, report } = mergeBackup(snapshot(), plain(incoming), strategy, reserved); // plain : `incoming` vient d'un état réactif, que structuredClone ne copie pas
  const { day, plan, ...rest } = user;
  Object.assign(state.user, rest);
  state.user.week = normalizeUserWeek(state.base.week, state.user.week, state.base.days.map((d) => d.id));
  const dayTypeIds = (state.base.config?.dayTypes ?? []).map((t) => t.id);
  // null = la sauvegarde n'en contient pas (format 1, ou pas de planning) : on garde l'actuel. Objet day.js : mêmes références (Ma journée le lit).
  const maxTweaks = state.base.config?.planner?.tune?.maxTweaks;
  if (day) Object.assign(state.day, sanitizeDay(day, dayTypeIds, { maxTweaks }));
  const restored = plan ? sanitizePlan(plan, { dayTypeIds, adjust: state.base.config?.planner?.adjust, maxTweaks }) : null;
  if (restored) { state.plan = restored; state.planUndo = null; }
  return report;
}
