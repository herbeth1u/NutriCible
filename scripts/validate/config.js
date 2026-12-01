// scripts/validate/config.js : listes de config.json (catégories, tags, types d'aliment, saisons) et seuils de densité.
// Entrées : config et le collecteur d'erreurs.
// Sorties : checkConfig, qui rend les listes que les autres contrôles référencent.
import { isNum, dup } from './values.js';

/** @returns {{cats, mtags, ftypes, seasonIds}} */
export function checkConfig(config, { err }) {
  const cats = config.categories ?? [];
  const mtags = config.manualTags ?? [];
  const ftypes = config.foodTypes ?? [];
  const seasonIds = (config.seasons ?? []).map((s) => s.id);
  for (const [label, list] of Object.entries({ categories: cats, manualTags: mtags, foodTypes: ftypes })) {
    if (!list.length) err(`config : liste « ${label} » vide`);
    for (const v of list) if (/,/.test(v)) err(`config : « ${v} » contient une virgule (séparateur des colonnes à choix multiples de Notion)`);
    for (const v of dup(list)) err(`config : « ${v} » en double dans « ${label} »`);
  }
  for (const c of cats) {
    const t = config.density?.[c];
    if (!t || !isNum(t.lightMax) || !isNum(t.moderateMax) || t.lightMax >= t.moderateMax) err(`config : seuils de densité invalides pour « ${c} »`);
  }
  if ((config.densityLevels ?? []).length !== 3) err('config : densityLevels doit contenir 3 niveaux');
  return { cats, mtags, ftypes, seasonIds };
}
