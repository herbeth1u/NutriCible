// src/store/variants.js — substitution en masse, lecture seule : aperçu des variantes, pastilles des candidats, contrôle des noms.
// Entrées : le planning lu, le contexte et les repas résolus (derived.js) ; src/variants/bulk.js (calcul pur).
// Sorties : bulkTotal, bulkBadges, bulkPreview, bulkIssues. L'application au planning est `applyBulkSubstitution` (plan.js).

import * as C from '../calc.js';
import { DEFAULT_BASIS } from '../substitute.js';
import { MONTH_NAMES, inSeason, mealInSeason } from '../season.js';
import { foodUsage } from '../planner.js';
import { planBulk } from '../variants/bulk.js';
import { config, foodIdx, mealIdx, meals, plannerCtx, planView, resolveCtx } from './derived.js';
import { mealNames } from './meals.js';

/** Quantité totale de `foodId` dans la liste de courses (crue), ramenée à l'état de référence de l'aliment : celle que le panneau de choix compare. */
export function bulkTotal(foodId) {
  const food = foodIdx.value.get(foodId);
  const e = planView.value?.shopping.groups.flatMap((g) => g.items).find((x) => x.id === foodId);
  return food && e ? C.convertQty(food, e.qty, 'cru', food.state) : 0;
}

/**
 * Pastilles des candidats du panneau de choix : « hors saison en <mois> » (seulement si le planning a un mois) et « déjà dans N repas »
 * (N repas concernés qui contiennent déjà le candidat). Map<idAliment, string[]> ; absent = aucune pastille.
 */
export function bulkBadges(foodId) {
  const month = planView.value?.month ?? null;
  const used = new Map(); // idAliment → nombre de repas concernés qui le contiennent
  for (const mealId of new Set(foodUsage(planView.value?.days ?? [], foodId).map((r) => r.mealId))) {
    for (const id of new Set(mealIdx.value.get(mealId)?.lines.filter((l) => l.kind === 'food').map((l) => l.id) ?? [])) used.set(id, (used.get(id) ?? 0) + 1);
  }
  const out = new Map();
  for (const f of foodIdx.value.values()) {
    if (f.id === foodId) continue;
    const b = [];
    if (month && !inSeason(f.months, month)) b.push(`hors saison en ${MONTH_NAMES[month - 1]}`);
    if (used.has(f.id)) b.push(`déjà dans ${used.get(f.id)} repas`);
    if (b.length) out.set(f.id, b);
  }
  return out;
}

/** Aperçu de la substitution de `foodId` par `newFoodId` dans la semaine : les variantes de `planBulk`, avec le drapeau `offSeason` (variante ou repas réutilisé hors saison au mois du planning). */
export function bulkPreview(foodId, newFoodId, basis = DEFAULT_BASIS) {
  const view = planView.value;
  if (!view) return { month: null, variants: [] };
  const { variants } = planBulk({ ctx: plannerCtx.value, view, meals: meals.value, foodId, newFoodId, basis });
  const month = view.month ?? null;
  const offSeason = (v) => {
    if (!month || v.status === 'impossible') return false;
    const m = v.reuseId ? mealIdx.value.get(v.reuseId) : C.resolveMeal({ ...v.draft, id: 'apercu' }, resolveCtx.value);
    return !mealInSeason(m, month);
  };
  return { month, variants: variants.map((v) => ({ ...v, offSeason: offSeason(v) })) };
}

/**
 * Problèmes de nom des variantes cochées à créer (Map clé → message) : vide, plus long que `variants.nameMax`, déjà pris par un repas
 * ou par une autre ligne cochée de l'aperçu (`C.nameTaken`). Les lignes réutilisées, décochées ou impossibles n'ont pas de nom à contrôler.
 */
export function bulkIssues(variants) {
  const max = config.value?.variants?.nameMax ?? 120;
  const taken = mealNames();
  const issues = new Map();
  for (const v of variants) {
    if (!v.checked || v.reuseId || v.status === 'impossible') continue;
    const name = v.draft.name.trim();
    if (!name) issues.set(v.key, 'Le nom est vide.');
    else if (name.length > max) issues.set(v.key, `Le nom dépasse ${max} caractères.`);
    else if (C.nameTaken(name, taken)) issues.set(v.key, 'Ce nom est déjà pris par un autre repas ou une autre variante.');
    taken.push(name);
  }
  return issues;
}
