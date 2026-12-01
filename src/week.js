// src/week.js — semaine type { label, active, cheat } × 7 et son bilan : enveloppe de balanceWeek (src/calc/balance.js).
// Fonctions pures. Entrées : la semaine d'origine (data/days.json), celle de l'utilisateur (state.user.week), le profil et la config.
// Sorties : WEEK_LENGTH, effectiveWeek, normalizeUserWeek, weekPlan.

import { balanceParams, balanceWeek, profileStatus, restKcal } from './calc.js';
import { DEFAULT_ACTIVE_MAX, readActive } from './day.js';

/** Nombre de jours de la semaine type (Lundi à Dimanche) : il ne change pas. */
export const WEEK_LENGTH = 7;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const validEntry = (e) => isObj(e) && typeof e.active === 'number' && Number.isFinite(e.active);

/**
 * Semaine type effective : celle de l'utilisateur ({ active, cheat } par jour) sur la semaine d'origine de data/days.json.
 * Par rang, l'entrée de `userWeek` si elle est valide (calories actives numériques ; `active` arrondi et borné, `cheat` booléen strict),
 * sinon celle de `baseWeek` ; une liste de longueur différente de celle de `baseWeek` (7) est ignorée. Les libellés viennent toujours de `baseWeek`.
 * @param {{label:string, active:number, cheat:boolean}[]} baseWeek @param {{active:number, cheat:boolean}[]|null|undefined} userWeek
 * @param {{activeMax?: number}} [opts] plafond des calories actives (config.activity.max)
 * @returns {{label:string, active:number, cheat:boolean}[]}
 */
export function effectiveWeek(baseWeek, userWeek, { activeMax = DEFAULT_ACTIVE_MAX } = {}) {
  const custom = Array.isArray(userWeek) && userWeek.length === baseWeek.length ? userWeek : null;
  return baseWeek.map((w, i) => (custom && validEntry(custom[i]) ? { label: w.label, active: readActive(custom[i].active, activeMax), cheat: custom[i].cheat === true } : { ...w }));
}

/**
 * Forme stockée (state.user.week) d'une semaine choisie : `null` quand elle est celle d'origine, sinon la liste des 7 { active, cheat }
 * (entrées invalides ramenées à celles d'origine).
 * @returns {{active:number, cheat:boolean}[]|null}
 */
export function normalizeUserWeek(baseWeek, userWeek, opts) {
  const week = effectiveWeek(baseWeek, userWeek, opts);
  return week.every((w, i) => w.active === baseWeek[i].active && w.cheat === baseWeek[i].cheat) ? null : week.map(({ active, cheat }) => ({ active, cheat }));
}

/**
 * Budget de la semaine type : enveloppe de `balanceWeek` (dépense, demande, coupe, bonus reçu et repris, budget de chaque jour ; surplus, remboursé,
 * non remboursé et totaux de la semaine). null tant que le profil est incomplet (le calcul n'est jamais appelé sans dépense de repos).
 * @returns {{rows: {label:string, active:number, cheat:boolean, expenditure:number, demand:number, surplus:number, cut:number, bonus:number, take:number, budget:number}[],
 *   week: {surplus:number, repaid:number, unrepaid:number, expenditureTotal:number, budgetTotal:number}}|null}
 */
export function weekPlan(week, profile, config) {
  if (!profileStatus(profile).complete) return null;
  const out = balanceWeek(week.map(({ active, cheat }) => ({ active, cheat })), restKcal(profile, config.calc), balanceParams(config));
  return { rows: week.map((w, i) => ({ label: w.label, active: w.active, cheat: w.cheat, ...out.days[i] })), week: out.week };
}
