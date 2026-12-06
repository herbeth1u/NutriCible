// src/planner/sanitize.js — relecture d'un planning enregistré (stockage du navigateur ou dépôt synchronisé).
// Entrées : une valeur brute et les plages d'ajustement, plafond de retouches et plafond de calories actives de la config.
// Sorties : sanitizePlan (planning revalidé, ou null si la structure est inutilisable).

import { DEFAULT_MAX_TWEAKS } from '../tweaks.js';
import { DEFAULT_ACTIVE_MAX, readActive } from '../day.js';
import { isMonth } from '../season.js';
import { PLAN_VERSION } from './rules.js';
import { uint } from './rng.js';
import { clampAdjustWith } from './budget.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Retouches d'un jour : structure seulement (les recettes ne sont pas connues ici ; bornes et aliment sont vérifiés par `viewPlan`).
 * Garde les retouches [créneau, repas, ligne, aliment, grammes] bien formées d'un repas présent ou retiré du jour, sans doublon sur
 * (créneau, repas, ligne), au plus `max` dans l'ordre stocké, grammes arrondis à 0,01 g. Les autres sont ignorées sans erreur.
 */
function cleanTweaks(list, pairs, max) {
  if (!Array.isArray(list)) return [];
  const present = new Set(pairs.map(([slot, id]) => `${slot}\u0000${id}`));
  const seen = new Set();
  const out = [];
  const text = (v) => typeof v === 'string' && v !== '';
  for (const t of list) {
    if (out.length >= max) break;
    if (!Array.isArray(t) || t.length !== 5) continue;
    const [slot, id, line, foodId, grams] = t;
    if (!text(slot) || !text(id) || !Number.isInteger(line) || line < 0 || !text(foodId)) continue;
    if (typeof grams !== 'number' || !Number.isFinite(grams) || !(grams > 0) || grams > 10000) continue;
    const g = Math.round(grams * 100) / 100;
    const key = `${slot}\u0000${id}\u0000${line}`;
    if (!(g > 0) || !present.has(`${slot}\u0000${id}`) || seen.has(key)) continue;
    seen.add(key);
    out.push([slot, id, line, foodId, g]);
  }
  return out;
}

/**
 * Relit un planning enregistré (stockage du navigateur ou dépôt synchronisé) : calories actives (entier borné à 0 … `activeMax`), cheat meal (booléen
 * strict), listes et graines revalidés ; null si la structure est inutilisable (dont un jour sans calories actives numériques : un planning
 * de version 1, avec des types de journée, est converti par la migration 7 → 8 avant cette lecture). Les repas sont gardés tels quels : un repas supprimé depuis est signalé par `viewPlan`.
 * Un planning enregistré sans `adjust` ni `removed` (ancienne forme) se relit avec `adjust: 1` et `removed: []`.
 * `adjust` (config.planner.adjust) borne les ajustements aux plages de la config ; sans lui (lecture d'un planning avant le
 * chargement de la config), seuls les nombres strictement positifs sont gardés et la plage est revalidée au chargement.
 * `maxTweaks` (config.planner.tune.maxTweaks) : plafond de retouches par jour, 5 par défaut avant le chargement de la config.
 * @param {any} raw @param {{adjust?: object, maxTweaks?: number, activeMax?: number}} [opts]
 */
export function sanitizePlan(raw, { adjust, maxTweaks = DEFAULT_MAX_TWEAKS, activeMax = DEFAULT_ACTIVE_MAX } = {}) {
  if (!isObj(raw) || !Array.isArray(raw.days) || !raw.days.length || raw.days.length > 14) return null;
  const adj = (v, scope) => (Number.isFinite(v) && v > 0 ? (adjust ? clampAdjustWith(adjust, scope, v) : v) : 1);
  const mealPairs = (list) => (Array.isArray(list) ? list : []).filter((m) => Array.isArray(m) && typeof m[0] === 'string' && typeof m[1] === 'string').map((m) => [m[0], m[1]]);
  const days = [];
  for (const d of raw.days) {
    if (!isObj(d) || typeof d.label !== 'string' || !d.label.trim() || typeof d.active !== 'number' || !Number.isFinite(d.active)) return null;
    const day = { label: d.label.slice(0, 40), active: readActive(d.active, activeMax), cheat: d.cheat === true, seed: uint(d.seed), adjust: adj(d.adjust, 'day'), meals: mealPairs(d.meals), removed: mealPairs(d.removed) };
    const tweaks = cleanTweaks(d.tweaks, [...day.meals, ...day.removed], maxTweaks);
    if (tweaks.length) day.tweaks = tweaks; // clé absente quand il n'y a aucune retouche : un ancien planning ressort identique
    days.push(day);
  }
  return { v: PLAN_VERSION, seed: uint(raw.seed), month: isMonth(raw.month) ? raw.month : null, adjust: adj(raw.adjust, 'week'), days };
}
