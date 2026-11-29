// src/calc/filters.js — recherche, filtres combinables et tri des repas résolus.
// Entrées : des repas résolus (voir meal.js) et l'objet de filtres de l'interface.
// Sorties : defaultFilters, filterMeals, sortMeals.

import { normalize, roundDisplay } from './format.js';

// ---------------------------------------------------------------- recherche, filtres, tri
export const defaultFilters = () => ({
  q: '', categories: [], contexts: [], foods: [], foodTypes: [], densities: [], tags: [], origins: [],
  kcalMin: null, kcalMax: null, proteinMin: null, carbsMin: null, carbsMax: null, fiberMin: null, fiberMax: null, timeMax: null,
  sort: 'name', dir: 1,
});

const has = (v) => v !== null && v !== undefined && v !== '' && !Number.isNaN(Number(v));

/** Filtres combinables : ET entre groupes différents, OU au sein d'un même groupe. */
export function filterMeals(meals, f) {
  const words = normalize(f.q).split(/\s+/).filter(Boolean);
  return meals.filter((m) => {
    if (words.length) {
      const hay = normalize([m.name, ...m.lines.map((l) => l.food?.name), ...m.tags].join(' '));
      if (!words.every((w) => hay.includes(w))) return false;
    }
    if (f.categories.length && !f.categories.includes(m.category)) return false;
    if (f.contexts.length && !m.contexts.some((c) => f.contexts.includes(c))) return false;
    if (f.foods.length && !m.lines.some((l) => l.kind === 'food' && f.foods.includes(l.id))) return false;
    if (f.foodTypes.length && !m.lines.some((l) => l.kind === 'food' && l.food && f.foodTypes.includes(l.food.type))) return false;
    if (f.densities.length && !f.densities.includes(m.density.id)) return false;
    if (f.tags.length && !f.tags.some((t) => m.tags.some((mt) => mt === t || mt.startsWith(`${t} (`)))) return false;
    if (f.origins.length && !f.origins.includes(m.origin)) return false;
    const t = m.totals;
    if (has(f.kcalMin) && roundDisplay(t.kcal) < +f.kcalMin) return false;
    if (has(f.kcalMax) && roundDisplay(t.kcal) > +f.kcalMax) return false;
    if (has(f.proteinMin) && roundDisplay(t.protein) < +f.proteinMin) return false;
    if (has(f.carbsMin) && roundDisplay(t.carbs) < +f.carbsMin) return false;
    if (has(f.carbsMax) && roundDisplay(t.carbs) > +f.carbsMax) return false;
    if (has(f.fiberMin) && roundDisplay(t.fiber) < +f.fiberMin) return false;
    if (has(f.fiberMax) && roundDisplay(t.fiber) > +f.fiberMax) return false;
    if (has(f.timeMax) && (m.time ?? 0) > +f.timeMax) return false;
    return true;
  });
}

const SORT_KEYS = { kcal: (m) => m.totals.kcal, protein: (m) => m.totals.protein, carbs: (m) => m.totals.carbs, fiber: (m) => m.totals.fiber, time: (m) => m.time ?? 0 };
export function sortMeals(meals, key = 'name', dir = 1) {
  const out = [...meals];
  if (key === 'name') out.sort((a, b) => a.name.localeCompare(b.name, 'fr') * dir);
  else out.sort((a, b) => (SORT_KEYS[key](a) - SORT_KEYS[key](b)) * dir || a.name.localeCompare(b.name, 'fr'));
  return out;
}
