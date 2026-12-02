// src/store/variants.js — substitution en masse, lecture seule : aperçu des variantes, pastilles des candidats, contrôle des noms ; prompt et réponse d'une IA (src/ai/).
// Entrées : le planning lu, le contexte et les repas résolus (derived.js) ; src/variants/bulk.js (calcul pur) ; src/ai/ (format, prompt, analyse, patch : purs).
// Sorties : bulkTotal, bulkBadges, bulkPreview, bulkIssues ; aiLines, aiPrompt, aiReply, variantsItems, variantsPrompt, variantsReply, formAiItem. L'application au planning est `applyBulkSubstitution` (plan.js).

import * as C from '../calc.js';
import { DEFAULT_BASIS } from '../substitute.js';
import { MONTH_NAMES, inSeason, mealInSeason } from '../season.js';
import { foodUsage } from '../planner.js';
import { planBulk } from '../variants/bulk.js';
import { aiConfig } from '../ai/format.js';
import { buildPrompt } from '../ai/prompt.js';
import { parseReply } from '../ai/reply.js';
import { planPatches } from '../ai/patch.js';
import { config, foodIdx, internalIdx, mealIdx, meals, plannerCtx, planView, resolveCtx } from './derived.js';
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

// ------------------------------------------------------------------ IA par copier-coller : le magasin lit la config et les repas, la logique vit dans src/ai/.
/** Ingrédients d'un brouillon à la portion ×1 : aliments dans l'état de pesée `stateOf(aliment)` (celui de la fiche par défaut), puis ingrédients internes ; un aliment supprimé est ignoré. */
export function aiLines(draft, stateOf = C.weighState) {
  const food = draft.items.flatMap(([id, q]) => { const f = foodIdx.value.get(id); return f ? [{ name: f.name, qty: f.convertible ? C.convertQty(f, +q, f.state, stateOf(f)) : +q, unit: C.unitOf(f) }] : []; });
  return [...food, ...(draft.internal ?? []).map(([id, q]) => ({ name: internalIdx.value.get(id)?.name ?? id, qty: +q, unit: C.unitOf(internalIdx.value.get(id)) }))];
}

/** Le prompt unique de ces repas (src/ai/prompt.js) : aucun plafond. */
export const aiPrompt = (items) => buildPrompt(items, { config: config.value, foodIdx: foodIdx.value });

/**
 * Analyse de la réponse collée contre les `items` du prompt copié (src/ai/reply.js) et changements à appliquer (src/ai/patch.js, seulement si la réponse est acceptée).
 * `current` : les mêmes repas dans leur état d'aujourd'hui (même `ref`) : les champs identiques à ce texte sont écartés, même si le prompt a été copié avant une retouche.
 * @returns {{ok, complete, replies, missing, errors, warnings, total:number, patches:{id, ref, patch}[]}}
 */
export function aiReply(items, text, current = items) {
  const cfg = aiConfig(config.value);
  const reply = parseReply(text, items, cfg);
  const now = new Map(current.map((c) => [c.ref ?? c.id, c]));
  const plan = items.map((it) => { const c = now.get(it.ref ?? it.id); return c ? { ...it, name: c.name, prep: c.prep, notes: c.notes, tags: c.tags } : it; });
  const patches = reply.ok ? planPatches(plan, reply.replies, cfg).map((p) => ({ ...p, ref: items.find((it) => it.id === p.id).ref })) : [];
  return { ...reply, total: items.length, patches };
}

/** Repas obligatoires du prompt d'un aperçu en masse : les variantes cochées à créer (ni réutilisées, ni impossibles), lues dans les brouillons de l'aperçu ; `ref` = clé de la ligne. */
export const variantsItems = (variants) => variants.filter((v) => v.checked && !v.reuseId && v.status !== 'impossible').map((v, i) => ({
  id: `v${i + 1}`, ref: v.key, mandatory: true, category: v.draft.category, lines: aiLines(v.draft), name: v.draft.name, prep: v.draft.prep ?? '', notes: v.draft.notes ?? '', tags: v.draft.tags ?? [],
  change: { oldFoodId: v.foodId, newFoodId: v.newFoodId, originName: v.sourceName },
}));
export const variantsPrompt = (variants) => aiPrompt(variantsItems(variants));
export const variantsReply = (variants, text) => aiReply(variantsItems(variants), text);

/**
 * Le repas du formulaire pour le prompt, lu dans le brouillon courant (`draft` : { name, category, tags, prep, notes, items, internal }) ; null sans ingrédient.
 * `substitution` (prop du formulaire) ajoute la ligne « changement » : ancien aliment → nouvel aliment, repas d'origine.
 */
export function formAiItem(draft, { stateOf, substitution = null } = {}) {
  const lines = aiLines(draft, stateOf);
  if (!lines.length) return null;
  const origin = substitution ? mealIdx.value.get(substitution.sourceMealId) : null;
  const change = origin && substitution.oldFoodId && substitution.newFoodId ? { oldFoodId: substitution.oldFoodId, newFoodId: substitution.newFoodId, originName: origin.name } : null;
  return { id: 'v1', ref: 'form', mandatory: true, category: draft.category, lines, name: draft.name, prep: draft.prep ?? '', notes: draft.notes ?? '', tags: draft.tags ?? [], ...(change ? { change } : {}) };
}
