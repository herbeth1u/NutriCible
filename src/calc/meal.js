// src/calc/meal.js — résolution d'un repas (lignes, totaux, densité, tags), repas retouché, impact d'une modification d'aliment.
// Entrées : la définition d'un repas, l'index des aliments, les ingrédients internes, la config ; le calcul vit ici et nulle part ailleurs.
// Sorties : densityOf, autoTags, resolveMeal, withQuantities, foodImpact.

import { intersectMonths } from '../season.js';
import { roundDisplay } from './format.js';
import { normPer100, scale, sum, zero } from './macros.js';

// ---------------------------------------------------------------- repas
/** Densité 🟢/🟡/🔴 : seuils de kcal propres à chaque catégorie de repas. */
export function densityOf(kcal, category, config) {
  const t = config.density[category] ?? config.density['Dîner'];
  const k = roundDisplay(kcal);
  const idx = k <= t.lightMax ? 0 : k <= t.moderateMax ? 1 : 2;
  return { ...config.densityLevels[idx], index: idx };
}

/** Tags calculables (mêmes règles pour le recueil et les repas perso). */
export function autoTags(totals, seasons, category, config) {
  const r = config.autoTags;
  const tags = [];
  if ((!r.okBeforeEffort.categories || r.okBeforeEffort.categories.includes(category)) && roundDisplay(totals.fiber) <= r.okBeforeEffort.maxFiber) tags.push(r.okBeforeEffort.label);
  if (roundDisplay(totals.protein) >= r.highProtein.minProtein) tags.push(r.highProtein.label);
  if (roundDisplay(totals.fiber) >= r.highFiber.minFiber) tags.push(r.highFiber.label);
  for (const s of seasons) tags.push(`${r.seasonal.label} (${config.seasons.find((x) => x.id === s)?.label ?? s})`);
  return tags;
}

/** Nombre de parts d'un plat à manger en plusieurs fois : `def.batchParts` s'il est un entier de 2 à 6 sur un repas du recueil qui n'est pas un cheat meal, sinon 0. Un repas perso ou une variante n'en a jamais. */
function partsOf(def) {
  const n = def.batchParts;
  return def.origin !== 'perso' && !def.cheat && Number.isInteger(n) && n >= 2 && n <= 6 ? n : 0;
}

/**
 * Résout un repas : lignes, totaux, densité, tags ; `batchParts` : parts d'un plat en plusieurs fois (0 = repas ordinaire).
 * @param {MealDef & {origin?:string}} def
 * @param {{foodIdx:Map<string,Food>, internalIdx:Map<string,any>, config:any, repl?:Object}} ctx
 */
export function resolveMeal(def, ctx) {
  const { foodIdx, internalIdx, config } = ctx;
  const rep = ctx.repl?.[def.id] ?? {};
  const lines = [];
  for (const [id0, g] of def.items ?? []) {
    const id = rep[id0] ?? id0;
    const food = foodIdx.get(id) ?? null;
    lines.push({ kind: 'food', id, food, qty: g, macros: food ? scale(food.per100, g / 100) : zero(), missing: !food, missingId: id0 });
  }
  for (const [id, g] of def.internal ?? []) {
    const ing = internalIdx.get(id);
    const food = ing ? { id, name: ing.name, per100: normPer100(ing.per100), estimated: true, unit: 'g', state: 'tel quel', internal: true, convertible: false } : null;
    lines.push({ kind: 'internal', id, food, qty: g, macros: food ? scale(food.per100, g / 100) : zero(), missing: !food, missingId: id });
  }
  const incomplete = lines.some((l) => l.missing);
  const totals = def.cheat ? normPer100(def.cheat) : sum(lines.map((l) => l.macros));
  const seasons = [...new Set(lines.filter((l) => l.kind === 'food' && l.food?.season).map((l) => l.food.season))];
  // Mois où tous les aliments à fenêtre sont de saison : null = aucune fenêtre ; [] = aucun mois ne convient. Valeur dérivée, jamais stockée.
  const seasonMonths = intersectMonths(lines.filter((l) => l.kind === 'food' && l.food).map((l) => l.food.months));
  const category = def.category;
  const auto = def.cheat ? [] : autoTags(totals, seasons, category, config); // un cheat meal est un bloc estimé : pas de tags automatiques
  const manual = def.tags ?? [];
  const mainFoods = [...new Set(lines.filter((l) => l.kind === 'food' && l.food).map((l) => l.food.name))];
  return {
    id: def.id, name: def.name, category, origin: def.origin ?? 'recueil',
    manualTags: manual, time: def.time ?? null,
    prep: def.prep ?? '', variant: def.variant ?? '', notes: def.notes ?? '', cheat: def.cheat ?? null, batchParts: partsOf(def),
    lines, totals, incomplete, seasons, seasonMonths, mainFoods,
    density: densityOf(totals.kcal, category, config),
    autoTags: auto, tags: [...auto, ...manual],
    estimated: !!def.cheat || lines.some((l) => l.food?.estimated),
    def,
  };
}

/**
 * Repas retouché : les lignes d'aliments dont l'index figure dans `qtyByLine` (Map ou objet index → grammes, avant facteur de
 * portion) prennent la nouvelle quantité, leurs macros sont recalculées comme dans `resolveMeal` (valeurs pour 100 g de l'aliment) et
 * `totals` est la même somme. Le reste (nom, catégorie, tags, densité, définition…) reste celui de la recette : une retouche ne
 * change pas le caractère du repas. Le résultat porte `tuned: true` et `tweaks: [{ line, foodId, base, qty }]` (pour l'affichage).
 * Sans aucune retouche applicable (quantité identique, ligne absente ou interne, aliment introuvable), le repas est rendu tel quel.
 * @param {ReturnType<typeof resolveMeal>} meal @param {Map<number, number>|Record<number, number>} qtyByLine
 */
export function withQuantities(meal, qtyByLine) {
  const entries = qtyByLine instanceof Map ? [...qtyByLine] : Object.entries(qtyByLine ?? {}).map(([i, q]) => [Number(i), q]);
  const byLine = new Map(entries);
  const tweaks = [];
  const lines = meal.lines.map((l, i) => {
    const q = byLine.get(i);
    if (meal.cheat || l.kind !== 'food' || l.missing || !l.food || !(q > 0) || q === l.qty) return l;
    tweaks.push({ line: i, foodId: l.id, base: l.qty, qty: q });
    return { ...l, qty: q, macros: scale(l.food.per100, q / 100) };
  });
  if (!tweaks.length) return meal;
  return { ...meal, lines, totals: sum(lines.map((l) => l.macros)), tuned: true, tweaks };
}

/** Impact d'une modification d'aliment : repas concernés, kcal avant → après, changements de densité. */
export function foodImpact(foodId, before, after, defs, config, internal, repl) {
  const mk = (idx) => ({ foodIdx: idx, internalIdx: new Map(internal.map((i) => [i.id, i])), config, repl });
  const out = [];
  for (const d of defs) {
    if (!(d.items ?? []).some(([id]) => (repl?.[d.id]?.[id] ?? id) === foodId)) continue;
    const a = resolveMeal(d, mk(before));
    const b = resolveMeal(d, mk(after));
    out.push({ id: d.id, name: d.name, before: a.totals.kcal, after: b.totals.kcal, densityBefore: a.density, densityAfter: b.density });
  }
  return out;
}
