// src/store/stored.js — lecture et assainissement des données utilisateur du stockage (au chargement, et à la prise de verrou de la synchronisation).
// Entrées : le stockage (storage.js) ; state.base (config et semaine type de data/), déjà chargé.
// Sorties : USER_KEYS (clés des données utilisateur, hors « Ma journée » et planning), readStoredUser → { user, day, plan }, tous assainis et revalidés (sans rien écrire).

import { sanitizeUser } from './format/sanitize.js';
import { sanitizeDay } from '../day.js';
import { sanitizePlan } from '../planner.js';
import { normalizeUserWeek } from '../week.js';
import { readKey } from './storage.js';
import { state } from './state.js';

export const USER_KEYS = ['profile', 'meals', 'foods', 'foodEdits', 'deletedFoods', 'replacements', 'week'];

export function readStoredUser() {
  const cfg = state.base.config;
  const { day: _day, plan: _plan, ...user } = sanitizeUser(Object.fromEntries(USER_KEYS.map((k) => [k, readKey(k, undefined)])));
  user.week = normalizeUserWeek(state.base.week, user.week, { activeMax: cfg.activity?.max }); // revalidée : days.json et le plafond ont pu changer
  return {
    user,
    day: sanitizeDay(readKey('day', null), { maxTweaks: cfg?.planner?.tune?.maxTweaks, activeMax: cfg?.activity?.max }),
    plan: sanitizePlan(readKey('plan', null), { adjust: cfg.planner?.adjust, maxTweaks: cfg.planner?.tune?.maxTweaks, activeMax: cfg.activity?.max }),
  };
}
