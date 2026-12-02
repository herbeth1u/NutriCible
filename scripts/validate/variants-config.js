// scripts/validate/variants-config.js : bloc `variants` de config.json (noms de variantes : longueur maximale et qualificatifs de cuisson).
// Entrées : config et le collecteur d'erreurs.
// Sorties : checkVariantsConfig. Le bloc est obligatoire (le site est statique, la config est toujours chargée).
import { fold, isObj } from './values.js';

export const NAME_MAX_RANGE = [40, 200];

export function checkVariantsConfig(config, { err }) {
  const v = config.variants;
  if (!isObj(v)) return err('config.variants : bloc manquant (objet attendu : nameMax, qualifiers)');
  const [lo, hi] = NAME_MAX_RANGE;
  if (!Number.isInteger(v.nameMax) || v.nameMax < lo || v.nameMax > hi) err(`config.variants.nameMax : entier de ${lo} à ${hi} attendu`);
  if (!Array.isArray(v.qualifiers) || !v.qualifiers.length) return err('config.variants.qualifiers : liste de mots non vide attendue');
  const seen = new Set();
  for (const w of v.qualifiers) {
    if (typeof w !== 'string' || !w.trim()) { err('config.variants.qualifiers : chaque qualificatif est un mot non vide'); continue; }
    if (/[\s,]/.test(w)) err(`config.variants.qualifiers : « ${w} » contient une espace ou une virgule`);
    if (seen.has(fold(w))) err(`config.variants.qualifiers : « ${w} » en double (après minuscules et accents retirés)`);
    seen.add(fold(w));
  }
}
