// scripts/validate/ai-config.js : bloc `ai` de config.json (format et analyse de la réponse d'une IA : version, limites, tolérance, indices des tags).
// Entrées : config et le collecteur d'erreurs.
// Sorties : checkAiConfig. Le bloc est obligatoire (le site est statique, la config est toujours chargée).
import { isObj } from './values.js';

export const TOLERANCE_RANGE = [0, 5];
export const HINT_MAX = 80;
const LIMIT_KEYS = ['nom', 'preparation', 'note'];

export function checkAiConfig(config, { err }) {
  const a = config.ai;
  if (!isObj(a)) return err('config.ai : bloc manquant (objet attendu : formatVersion, limits, quantityTolerance, tagHints)');
  if (a.formatVersion !== 1) err('config.ai.formatVersion : vaut 1 (seule version du format NUTRICIBLE REPAS)');
  if (!isObj(a.limits)) err('config.ai.limits : objet attendu (nom, preparation, note)');
  else {
    for (const k of LIMIT_KEYS) if (!Number.isInteger(a.limits[k]) || a.limits[k] <= 0) err(`config.ai.limits.${k} : entier positif attendu`);
    const max = config.variants?.nameMax;
    if (Number.isInteger(a.limits.nom) && Number.isInteger(max) && a.limits.nom > max) err(`config.ai.limits.nom : au plus config.variants.nameMax (${max})`);
  }
  const [lo, hi] = TOLERANCE_RANGE;
  if (typeof a.quantityTolerance !== 'number' || !Number.isFinite(a.quantityTolerance) || a.quantityTolerance < lo || a.quantityTolerance > hi) err(`config.ai.quantityTolerance : nombre de ${lo} à ${hi} attendu`);
  if (!isObj(a.tagHints)) return err('config.ai.tagHints : objet attendu (un indice par tag de manualTags)');
  const tags = Array.isArray(config.manualTags) ? config.manualTags : [];
  for (const k of Object.keys(a.tagHints)) if (!tags.includes(k)) err(`config.ai.tagHints : « ${k} » n'est pas un tag de manualTags`);
  for (const t of tags) {
    const h = a.tagHints[t];
    if (typeof h !== 'string' || !h.trim()) err(`config.ai.tagHints : indice manquant pour le tag « ${t} » (chaîne non vide attendue)`);
    else if (h.length > HINT_MAX || /[\r\n]/.test(h)) err(`config.ai.tagHints : l'indice de « ${t} » dépasse ${HINT_MAX} caractères ou contient un retour à la ligne`);
  }
}
