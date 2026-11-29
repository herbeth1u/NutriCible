// scripts/validate/config.js : listes de config.json (catégories, contextes, tags, types d'aliment, journées types, sorties).
// Entrées : config et le collecteur d'erreurs.
// Sorties : checkConfig, qui rend les listes que les autres contrôles référencent.
import { isNum, dup } from './values.js';

/** @returns {{cats, ctxs, mtags, ftypes, seasonIds, dayTypes}} */
export function checkConfig(config, { err }) {
  const cats = config.categories ?? [];
  const ctxs = config.contexts ?? [];
  const mtags = config.manualTags ?? [];
  const ftypes = config.foodTypes ?? [];
  const seasonIds = (config.seasons ?? []).map((s) => s.id);
  const dayTypes = config.dayTypes ?? [];
  for (const [label, list] of Object.entries({ categories: cats, contexts: ctxs, manualTags: mtags, foodTypes: ftypes })) {
    if (!list.length) err(`config : liste « ${label} » vide`);
    for (const v of list) if (/,/.test(v)) err(`config : « ${v} » contient une virgule (séparateur des colonnes à choix multiples de Notion)`);
    for (const v of dup(list)) err(`config : « ${v} » en double dans « ${label} »`);
  }
  for (const c of cats) {
    const t = config.density?.[c];
    if (!t || !isNum(t.lightMax) || !isNum(t.moderateMax) || t.lightMax >= t.moderateMax) err(`config : seuils de densité invalides pour « ${c} »`);
  }
  if ((config.densityLevels ?? []).length !== 3) err('config : densityLevels doit contenir 3 niveaux');
  for (const d of dayTypes) {
    if (!ctxs.includes(d.context)) err(`config : journée type « ${d.id} » : contexte « ${d.context} » inconnu`);
    if (d.outing && !(config.outings ?? []).some((o) => o.id === d.outing)) err(`config : journée type « ${d.id} » : sortie « ${d.outing} » inconnue`);
    if (!isNum(d.kcalFactor) || d.kcalFactor <= 0 || !isNum(d.fatPerKg) || d.fatPerKg <= 0) err(`config : journée type « ${d.id} » : coefficients invalides`);
  }
  for (const v of dup(dayTypes.map((d) => d.id))) err(`config : journée type « ${v} » en double`);
  const outs = config.outings ?? [];
  outs.forEach((o, i) => { if (i > 0 && outs[i - 1].maxKcal + 1 !== o.minKcal) err(`config : les plages de sorties ne sont pas contiguës (${o.id})`); });
  return { cats, ctxs, mtags, ftypes, seasonIds, dayTypes };
}
