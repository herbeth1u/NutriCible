// src/store/derived.js — toutes les valeurs dérivées (computed) : aliments, repas, cibles, « Ma journée », semaine type, mois, planning lu.
// Entrées : state (state.base, state.user, state.day, state.plan, state.ui.month) ; l'horloge, lue ici seulement (clockMonth).
// Sorties : config, foodIdx, foods, meals, mealIdx, targets, dayRows, dayTotals, week, clockMonth, monthSelected, plannerCtx, planView, planMonthNote… (liste : README.md).

import { computed, ref } from '../vue.js';
import * as C from '../calc.js';
import { effectiveFactor } from '../day.js';
import { referenceKcal, viewPlan, weekTypes } from '../planner.js';
import { effectiveMonth, MONTH_NAMES, monthOfDate } from '../season.js';
import { tweakedMeal, tweakLimits } from '../tweaks.js';
import { effectiveWeek, normalizeUserWeek } from '../week.js';
import { state } from './state.js';

// ------------------------------------------------------------------ valeurs dérivées
export const config = computed(() => state.base.config);
export const internalIdx = computed(() => new Map(state.base.internal.map((i) => [i.id, i])));
export const foodIdx = computed(() => C.buildFoodIndex({ foods: state.base.foods, internal: state.base.internal, perso: state.user.foods, edits: state.user.foodEdits, deleted: state.user.deletedFoods }));
export const foods = computed(() => [...foodIdx.value.values()]);
export const resolveCtx = computed(() => ({ foodIdx: foodIdx.value, internalIdx: internalIdx.value, config: config.value, repl: state.user.replacements }));
export const mealDefs = computed(() => [...state.base.meals.map((m) => ({ ...m, origin: 'recueil' })), ...state.user.meals.map((m) => ({ ...m, origin: 'perso' }))]);
export const meals = computed(() => mealDefs.value.map((d) => C.resolveMeal(d, resolveCtx.value)));
export const mealIdx = computed(() => new Map(meals.value.map((m) => [m.id, m])));
export const usage = computed(() => {
  const u = new Map();
  for (const m of meals.value) for (const id of new Set(m.lines.filter((l) => l.kind === 'food').map((l) => l.id))) u.set(id, (u.get(id) ?? 0) + 1);
  return u;
});
export const deletedFoods = computed(() => state.base.foods.filter((f) => state.user.deletedFoods.includes(f.id)));
export const profileStatus = computed(() => C.profileStatus(state.user.profile));
export const targets = computed(() => (profileStatus.value.complete && config.value ? C.allTargets(state.user.profile, config.value) : null));
/** Repas d'une ligne de « Ma journée » : la recette, retouchée par les `tweaks` de la ligne (seules les retouches valides à la lecture s'appliquent). */
const dayMeal = (it) => {
  const m = mealIdx.value.get(it.meal);
  return m && it.tweaks ? tweakedMeal(m, it.tweaks, tweakLimits(config.value)) : m;
};
export const dayRows = computed(() => state.day.items.map((it, index) => {
  const meal = dayMeal(it);
  return { ...it, index, factor: effectiveFactor(it, state.day.global), own: Number.isFinite(it.own), meal, tweaks: meal?.tweaks }; // `tweaks` : le détail à afficher (absent si non retouché)
}).filter((r) => r.meal));
export const dayTotals = computed(() => C.dayTotals(state.day.items.map((it) => ({ meal: it.meal, factor: effectiveFactor(it, state.day.global), resolved: dayMeal(it) })), mealIdx.value).totals);
export const dayTarget = computed(() => targets.value?.[state.day.dayType] ?? null);
export const foodTypes = computed(() => config.value?.foodTypes ?? []);
/** Semaine type effective : celle d'origine (data/days.json), avec les journées types choisies dans « Cibles et hypothèses » (state.user.week). */
export const week = computed(() => effectiveWeek(state.base.week, state.user.week, state.base.days.map((d) => d.id)));
/** La semaine type diffère-t-elle de celle d'origine ? */
export const weekCustom = computed(() => normalizeUserWeek(state.base.week, state.user.week, state.base.days.map((d) => d.id)) !== null);
// Mois de référence du Planificateur : `state.ui.month` est le forçage de l'utilisateur (null = aucun, le mois est celui de l'horloge).
// L'horloge n'est lue qu'ici (`clockMonth`, relue par `refreshClockMonth`) : les modules purs reçoivent le mois dans le contexte.
export const clockMonth = ref(monthOfDate(new Date()));
/** Relit l'horloge (`date` : pour les tests). Appelée par `generatePlan` et quand la page redevient visible (page restée ouverte d'un mois à l'autre). */
export const refreshClockMonth = (date = new Date()) => { clockMonth.value = monthOfDate(date); };
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshClockMonth(); });
/** Mois de référence : le mois forcé s'il existe, sinon celui de l'horloge (entier 1–12). */
export const monthSelected = computed(() => effectiveMonth(state.ui.month, clockMonth.value));
/** Contexte du planificateur : repas résolus, config, cibles (null sans profil), semaine type, kcal de référence des journées types, mois de référence. */
export const plannerCtx = computed(() => ({
  meals: meals.value, mealIdx: mealIdx.value, config: config.value, targets: targets.value,
  week: weekTypes(week.value, state.base.days), reference: referenceKcal(state.base.days, mealIdx.value), month: monthSelected.value,
}));
/** Planning lu : jours, budgets, facteurs, bilan, avertissements, liste de courses (tout est recalculé, rien n'est stocké). */
export const planView = computed(() => (state.plan && config.value ? viewPlan(plannerCtx.value, state.plan) : null));
/** Écart entre le mois de la semaine planifiée et le mois de référence (forcé ou de l'horloge) : texte à afficher, « » s'il n'y en a pas. */
export const planMonthNote = computed(() => {
  const plan = state.plan;
  const sel = monthSelected.value;
  if (!plan || plan.month === sel) return '';
  const wanted = MONTH_NAMES[sel - 1];
  if (!(plan.month >= 1 && plan.month <= 12)) return `Cette semaine a été préparée sans tenir compte de la saison. Génère-la à nouveau pour appliquer ${wanted}.`;
  return `Cette semaine a été préparée pour ${MONTH_NAMES[plan.month - 1]}. Génère-la à nouveau pour ${wanted}.`;
});
