// src/backup/sanitize.js — modèle vide des données utilisateur et relecture sûre : ne garde que les clés connues, avec les bons types.
// Entrées : des données de forme quelconque (fichier modifié à la main, stockage local) déjà migrées au format courant ; les validateurs de day.js, planner.js, season.js et week.js.
// Sorties : emptyUser, EDIT_KEYS, sanitizeProfile, sanitizeMeal, sanitizeFood, sanitizeUser ; isObj, num et str servent aux autres modules du dossier.

import { emptyProfile, RAW_STATES, side } from '../calc.js';
import { readActive, sanitizeDay } from '../day.js';
import { sanitizePlan } from '../planner.js';
import { isValidMonths } from '../season.js';
import { WEEK_LENGTH } from '../week.js';

export const emptyUser = () => ({ profile: emptyProfile(), meals: [], foods: [], foodEdits: {}, deletedFoods: [], replacements: {}, day: null, plan: null, week: null });

export const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
export const str = (v) => (typeof v === 'string' ? v : '');
const strs = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
const pairs = (v) => (Array.isArray(v) ? v.filter((p) => Array.isArray(p) && typeof p[0] === 'string' && num(p[1]) > 0).map((p) => [p[0], p[1]]) : []);

const PER100_KEYS = ['kcal', 'protein', 'carbs', 'fat', 'fiber'];
const cleanPer100 = (p) => Object.fromEntries(PER100_KEYS.map((k) => [k, isObj(p) && num(p[k]) !== null && p[k] >= 0 ? p[k] : 0]));
const cleanPortion = (p) => (isObj(p) && str(p.label) && num(p.g) > 0 ? { label: p.label, g: p.g } : null);
/** Clés autorisées dans la modification d'un aliment du recueil. */
export const EDIT_KEYS = ['name', 'type', 'season', 'months', 'per100', 'coef', 'weigh', 'portion', 'note', 'estimated'];

/** Raccourcis du curseur de calories actives : exactement 4 entiers de 0 à SHORTCUT_MAX, ou null (valeur par défaut de la config). */
const SHORTCUT_MAX = 20000;
const cleanShortcuts = (v) => Array.from({ length: 4 }, (_, k) => (Array.isArray(v) && num(v[k]) !== null && v[k] >= 0 ? Math.min(SHORTCUT_MAX, Math.round(v[k])) : null));

export function sanitizeProfile(p) {
  if (!isObj(p)) return emptyProfile();
  return {
    sex: p.sex === 'M' || p.sex === 'F' ? p.sex : '', age: num(p.age), heightCm: num(p.heightCm), weightKg: num(p.weightKg),
    weightMinKg: num(p.weightMinKg), weightMaxKg: num(p.weightMaxKg), restingKcal: num(p.restingKcal), activeShortcuts: cleanShortcuts(p.activeShortcuts),
  };
}

/** Semaine type choisie : 7 { active, cheat } (calories actives numériques ; entier borné, cheat booléen strict), sinon null (semaine d'origine). */
const cleanWeek = (w) => (Array.isArray(w) && w.length === WEEK_LENGTH && w.every((e) => isObj(e) && num(e.active) !== null) ? w.map((e) => ({ active: readActive(e.active), cheat: e.cheat === true })) : null);

export function sanitizeMeal(m) {
  if (!isObj(m) || !str(m.id) || !str(m.name)) return null;
  return {
    id: m.id, name: m.name, category: str(m.category), tags: strs(m.tags),
    time: num(m.time), notes: str(m.notes), prep: str(m.prep), variant: str(m.variant),
    items: pairs(m.items), internal: pairs(m.internal),
  };
}

export function sanitizeFood(f) {
  if (!isObj(f) || !str(f.id) || !str(f.name)) return null;
  const out = { id: f.id, name: f.name, type: str(f.type) || 'Autres', state: str(f.state) || 'tel quel', unit: f.unit === 'ml' ? 'ml' : 'g', per100: cleanPer100(f.per100), estimated: !!f.estimated };
  if (str(f.note)) out.note = f.note;
  if (str(f.season)) out.season = f.season;
  if (isValidMonths(f.months)) out.months = [...f.months]; // un `months` invalide est ignoré sans rejeter l'aliment
  const portion = cleanPortion(f.portion);
  if (portion) out.portion = portion;
  if (num(f.coef) > 0 && (out.state === 'cuit' || RAW_STATES.includes(out.state))) { out.coef = f.coef; out.weigh = f.weigh === 'cru' || f.weigh === 'cuit' ? f.weigh : side(out.state); }
  return out;
}

function sanitizeEdits(e) {
  const out = {};
  if (!isObj(e)) return out;
  for (const [id, patch] of Object.entries(e)) {
    if (!isObj(patch)) continue;
    const p = {};
    for (const k of EDIT_KEYS) {
      if (!(k in patch)) continue;
      if (k === 'months') { if (patch.months === null || isValidMonths(patch.months)) p.months = patch.months === null ? null : [...patch.months]; } // null = « toute l'année » : écrase la fenêtre du recueil
      else p[k] = k === 'per100' ? cleanPer100(patch[k]) : k === 'portion' ? cleanPortion(patch[k]) : patch[k];
    }
    if (Object.keys(p).length) out[id] = p;
  }
  return out;
}

/** Ne garde que les clés connues, avec les bons types : une sauvegarde modifiée à la main ne casse rien. */
export function sanitizeUser(raw) {
  const u = emptyUser();
  if (!isObj(raw)) return u;
  u.profile = sanitizeProfile(raw.profile);
  u.meals = (Array.isArray(raw.meals) ? raw.meals : []).map(sanitizeMeal).filter(Boolean);
  u.foods = (Array.isArray(raw.foods) ? raw.foods : []).map(sanitizeFood).filter(Boolean);
  u.foodEdits = sanitizeEdits(raw.foodEdits);
  u.deletedFoods = strs(raw.deletedFoods);
  if (isObj(raw.replacements)) {
    for (const [mealId, map] of Object.entries(raw.replacements)) {
      if (!isObj(map)) continue;
      const m = Object.fromEntries(Object.entries(map).filter(([, v]) => typeof v === 'string'));
      if (Object.keys(m).length) u.replacements[mealId] = m;
    }
  }
  u.day = isObj(raw.day) ? sanitizeDay(raw.day) : null; // plafond des calories actives par défaut ; revalidé au chargement (la config n'est pas connue ici)
  u.plan = sanitizePlan(raw.plan);
  u.week = cleanWeek(raw.week); // revalidée au chargement (days.json n'est pas connu ici)
  return u;
}
