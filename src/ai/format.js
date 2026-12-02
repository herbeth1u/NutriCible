// src/ai/format.js : constantes du format NUTRICIBLE REPAS (en-tête, clés, statuts, fin), `fold`, lecture du bloc `ai` de config.json.
// Entrées : config.json (blocs `ai`, `manualTags`, `planner.rules.offalTag`).
// Sorties : fold, headerOf, END, KEYS, STATUS, aiConfig, qtyText. Pur : aucun DOM, aucun store, aucune valeur de réglage en dur.

import { fold } from '../variants/name.js';

export { fold };

/** Mot qui ouvre la ligne d'en-tête ; la ligne complète est `headerOf(ai.formatVersion)`. */
export const HEADER_WORD = 'NUTRICIBLE';
export const headerOf = (version) => `NUTRICIBLE REPAS v${version}`;
/** Ligne qui ferme la réponse : sans elle, la réponse est incomplète. */
export const END = 'FIN';
/** Clés autorisées d'un bloc de réponse (forme `fold`). */
export const KEYS = ['statut', 'nom', 'preparation', 'note', 'tags'];
export const STATUS = { OK: 'ok', IMPROVE: 'ameliorer' };

/**
 * Réglages de la couche IA lus dans la config (aucune valeur par défaut : le bloc `ai` est obligatoire, voir scripts/validate/ai-config.js).
 * @returns {{formatVersion:number, limits:{nom:number,preparation:number,note:number}, tolerance:number, tagHints:object, allowedTags:string[], offalTag:string|null}}
 */
export function aiConfig(config) {
  const a = config.ai;
  return {
    formatVersion: a.formatVersion,
    limits: { nom: a.limits.nom, preparation: a.limits.preparation, note: a.limits.note },
    tolerance: a.quantityTolerance,
    tagHints: a.tagHints,
    allowedTags: [...config.manualTags],
    offalTag: config.planner?.rules?.offalTag ?? null,
  };
}

/** Quantité telle que le prompt l'écrit : entière, sauf sous 5 où l'on garde une décimale (virgule), sans séparateur de milliers. */
export const qtyText = (n) => String(Math.abs(n) < 5 && n !== Math.round(n) ? Math.round(n * 10) / 10 : Math.round(n)).replace('.', ',');
