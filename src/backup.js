// src/backup.js
// Sauvegarde et restauration JSON des données de l'utilisateur, avec migrations de format.
// ATTENTION : la sauvegarde contient le profil (données personnelles). Elle ne doit jamais
// être déposée dans le dépôt (le .gitignore exclut les fichiers nutricible-sauvegarde*.json).
// Pour faire évoluer le format : incrémenter FORMAT et ajouter une migration (n → n+1) dans MIGRATIONS.

import { emptyProfile, normalize, RAW_STATES, side } from './calc.js';
import { sanitizeDay } from './day.js';
import { sanitizePlan } from './planner.js';
import { isValidMonths } from './season.js';
import { WEEK_LENGTH } from './week.js';

export const APP = 'NutriCible';
// Format 2 : la sauvegarde contient aussi « Ma journée » (`day`) et le planning de la semaine (`plan`).
// `day` et `plan` valent null quand la sauvegarde n'en contient pas (fichier de format 1, ou pas de planning généré) : rien à restaurer.
// Format 3 : et la semaine type choisie dans « Cibles et hypothèses » (`week` : 7 identifiants de journées types, ou null = semaine d'origine de data/days.json).
// Format 4 : retouches de quantités (`plan.days[].tweaks` et `day.items[].tweaks`), absentes des fichiers de format 3 : aucune retouche.
// Un fichier de format 4 ouvert par une version plus ancienne est refusé (« version plus récente ») au lieu d'être lu en perdant les retouches.
// Format 5 : l'état de référence des aliments ⇄ du recueil (légumes frais, féculents, légumineuses sèches) passe de « cuit » à « cru » : valeurs pour 100 g
// de cru et quantités en cru dans les repas perso, les modifications de valeurs d'un aliment du recueil et les retouches (voir RAW_REFERENCE, migration 4 → 5).
// Format 6 : champ `months` (fenêtre de mois) des aliments perso et des retouches d'aliments, absent des fichiers de format 5 : aucune transformation (migration 5 → 6).
// Un fichier de format 6 ouvert par une version plus ancienne est refusé (« version plus récente ») au lieu d'être lu en perdant les fenêtres.
export const FORMAT = 6;

export const emptyUser = () => ({ profile: emptyProfile(), meals: [], foods: [], foodEdits: {}, deletedFoods: [], replacements: {}, day: null, plan: null, week: null });

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v) => (typeof v === 'string' ? v : '');
const strs = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
const pairs = (v) => (Array.isArray(v) ? v.filter((p) => Array.isArray(p) && typeof p[0] === 'string' && num(p[1]) > 0).map((p) => [p[0], p[1]]) : []);

export const uid = (prefix) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

const PER100_KEYS = ['kcal', 'protein', 'carbs', 'fat', 'fiber'];
const cleanPer100 = (p) => Object.fromEntries(PER100_KEYS.map((k) => [k, isObj(p) && num(p[k]) !== null && p[k] >= 0 ? p[k] : 0]));
const cleanPortion = (p) => (isObj(p) && str(p.label) && num(p.g) > 0 ? { label: p.label, g: p.g } : null);
/** Clés autorisées dans la modification d'un aliment du recueil. */
export const EDIT_KEYS = ['name', 'type', 'season', 'months', 'per100', 'coef', 'weigh', 'portion', 'note', 'estimated'];

export function sanitizeProfile(p) {
  if (!isObj(p)) return emptyProfile();
  return {
    sex: p.sex === 'M' || p.sex === 'F' ? p.sex : '', age: num(p.age), heightCm: num(p.heightCm), weightKg: num(p.weightKg),
    weightMinKg: num(p.weightMinKg), weightMaxKg: num(p.weightMaxKg), restingKcal: num(p.restingKcal), longActiveKcal: num(p.longActiveKcal),
  };
}

export function sanitizeMeal(m) {
  if (!isObj(m) || !str(m.id) || !str(m.name)) return null;
  return {
    id: m.id, name: m.name, category: str(m.category), contexts: strs(m.contexts), tags: strs(m.tags),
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
  u.day = isObj(raw.day) ? sanitizeDay(raw.day) : null; // le type de journée est revalidé au chargement (la config n'est pas connue ici)
  u.plan = sanitizePlan(raw.plan);
  u.week = Array.isArray(raw.week) && raw.week.length === WEEK_LENGTH && raw.week.every((x) => typeof x === 'string') ? [...raw.week] : null; // les identifiants sont revalidés au chargement (days.json n'est pas connu ici)
  return u;
}

/** Migrations successives : MIGRATIONS[n] transforme les données du format n vers n + 1. */
export const MIGRATIONS = {
  0: (d) => ({ ...d, replacements: d?.replacements ?? {} }),
  1: (d) => ({ ...d, day: d?.day ?? null, plan: d?.plan ?? null }), // « Ma journée » et planning : absents des sauvegardes de format 1
  2: (d) => ({ ...d, week: d?.week ?? null }), // semaine type personnalisée : absente des sauvegardes de format 2 (semaine d'origine)
  3: (d) => d, // format 4 : retouches de quantités, plan.days[].tweaks et day.items[].tweaks, absentes des fichiers de format 3 : aucune retouche
  4: (d) => toRawReference(d), // format 5 : référence « cru » pour les aliments du recueil qui étaient en « cuit » (quantités et valeurs à convertir)
  5: (d) => d, // format 6 : champ months des aliments et des retouches, absent des fichiers de format 5 : aucune transformation
};

// ------------------------------------------------------------------ format 5 : référence « cru »
/**
 * Aliments du recueil passés de la référence « cuit » à « cru » (coefficient = poids cuit ÷ poids cru, celui de data/foods.json au moment du passage).
 * Figé ici : la migration doit rester la même même si un coefficient du recueil change plus tard.
 * Conversion d'une quantité : cru = cuit ÷ coef ; des valeurs pour 100 g : cru = cuit × coef (une portion garde les mêmes macros).
 */
export const RAW_REFERENCE = Object.freeze({
  'pommes-de-terre': 0.95, 'pates-completes': 2.4, 'riz-complet': 2.6, 'crozets-sarrasin': 2.3, semoule: 2.7,
  'lentilles-vertes': 2.8, 'lentilles-corail': 2.7, 'pois-casses': 2.7,
  courgette: 0.85, champignons: 0.7, poireau: 0.9, carottes: 0.92, potimarron: 0.9, butternut: 0.9,
  'chou-fleur': 0.9, 'patate-douce': 0.95, oignon: 0.8,
});

const hasRaw = (id) => Object.prototype.hasOwnProperty.call(RAW_REFERENCE, id);
/** Quantité en cuit → en cru (au centième de gramme) ; tout ce qui n'est pas un aliment converti ou un nombre positif reste tel quel. */
const rawQty = (id, g) => (typeof id === 'string' && hasRaw(id) && num(g) > 0 ? Math.round((g / RAW_REFERENCE[id]) * 100) / 100 : g);
const rawPer100 = (id, p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, num(v) !== null ? Math.round(v * RAW_REFERENCE[id] * 1000) / 1000 : v]));

/** Migration 4 → 5, sur des données non relues (forme quelconque) : ne touche que ce qu'elle reconnaît. */
export function toRawReference(d) {
  if (!isObj(d)) return d;
  const out = { ...d };
  if (Array.isArray(d.meals)) out.meals = d.meals.map((m) => (isObj(m) && Array.isArray(m.items) ? { ...m, items: m.items.map((p) => (Array.isArray(p) ? [p[0], rawQty(p[0], p[1]), ...p.slice(2)] : p)) } : m));
  if (isObj(d.foodEdits)) {
    out.foodEdits = Object.fromEntries(Object.entries(d.foodEdits).map(([id, patch]) => [id, hasRaw(id) && isObj(patch) && isObj(patch.per100) ? { ...patch, per100: rawPer100(id, patch.per100) } : patch]));
  }
  // Retouches de quantités : « Ma journée » [ligne, idAliment, g] et planning [créneau, idRepas, ligne, idAliment, g].
  const tweaks = (list, idAt) => (Array.isArray(list) ? list.map((t) => (Array.isArray(t) ? t.map((x, i) => (i === t.length - 1 ? rawQty(t[idAt], x) : x)) : t)) : list);
  if (isObj(d.day) && Array.isArray(d.day.items)) out.day = { ...d.day, items: d.day.items.map((it) => (isObj(it) && Array.isArray(it.tweaks) ? { ...it, tweaks: tweaks(it.tweaks, 1) } : it)) };
  if (isObj(d.plan) && Array.isArray(d.plan.days)) out.plan = { ...d.plan, days: d.plan.days.map((day) => (isObj(day) && Array.isArray(day.tweaks) ? { ...day, tweaks: tweaks(day.tweaks, 3) } : day)) };
  return out;
}

/** Enchaîne les migrations à partir du format `from` jusqu'au format courant. */
export function migrateData(data, from) {
  let format = typeof from === 'number' ? from : 0;
  let out = data;
  while (format < FORMAT) { out = (MIGRATIONS[format] ?? ((d) => d))(out); format += 1; }
  return out;
}

export function migrate(file) {
  return migrateData(file.data, typeof file.format === 'number' ? file.format : 0);
}

// ------------------------------------------------------------------ données du stockage local
/** Clés du stockage local qui portent des données utilisateur (celles de la sauvegarde JSON). */
export const STORED_KEYS = ['profile', 'meals', 'foods', 'foodEdits', 'deletedFoods', 'replacements', 'week', 'day', 'plan'];

/**
 * Amène les données du stockage local au format courant, une seule fois : la clé `dataFormat` en garde le numéro.
 * Absente, elle vaut 4 si le navigateur a déjà servi (la clé `format` est écrite depuis la première version), sinon le format courant (rien à migrer).
 * kv : { get(clé) → valeur ou undefined, set(clé, valeur) }. Toutes les clés converties sont écrites avant `dataFormat`.
 * @returns {number} le format dont partaient les données
 */
export function migrateLocal(kv) {
  const used = kv.get('format') !== undefined;
  const stored = kv.get('dataFormat');
  const from = typeof stored === 'number' ? stored : used ? 4 : FORMAT;
  if (from < FORMAT) {
    const raw = Object.fromEntries(STORED_KEYS.map((k) => [k, kv.get(k)]));
    const data = migrateData(raw, from);
    for (const k of STORED_KEYS) if (raw[k] !== undefined && JSON.stringify(data[k]) !== JSON.stringify(raw[k])) kv.set(k, data[k]);
  }
  if (stored !== FORMAT) kv.set('dataFormat', FORMAT);
  return from;
}

export function serialize(user, now = new Date()) {
  return JSON.stringify({ app: APP, format: FORMAT, exportedAt: now.toISOString(), data: user }, null, 2);
}

export function backupFileName(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `nutricible-sauvegarde-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}

/** @returns {{ok:true, data:object, exportedAt:string|null}|{ok:false, error:string}} */
export function parseBackup(text) {
  let file;
  try { file = JSON.parse(text); } catch { return { ok: false, error: "Ce fichier n'est pas un JSON valide." }; }
  if (!isObj(file) || file.app !== APP) return { ok: false, error: "Ce fichier n'est pas une sauvegarde NutriCible." };
  if (typeof file.format === 'number' && file.format > FORMAT) return { ok: false, error: 'Cette sauvegarde vient d\'une version plus récente de NutriCible.' };
  return { ok: true, data: sanitizeUser(migrate(file)), exportedAt: str(file.exportedAt) || null };
}

function uniqueName(name, taken) {
  let n = `${name} (importé)`;
  for (let i = 2; taken.has(normalize(n)); i += 1) n = `${name} (importé ${i})`;
  return n;
}

/**
 * Fusion d'une sauvegarde dans les données courantes.
 * strategy : 'replace-all' (tout remplacer), ou en cas de conflit de nom/identifiant :
 *   'keep' (garder l'existant), 'replace' (remplacer par la sauvegarde), 'rename' (importer en renommant).
 * reserved : noms déjà pris par le recueil ({foods:Set, meals:Set} de noms normalisés) ; un conflit avec le recueil
 * se résout toujours par un renommage.
 */
export function mergeBackup(current, incoming, strategy = 'keep', reserved = {}) {
  if (strategy === 'replace-all') return { user: structuredClone(incoming), report: { mode: 'replace-all' } };
  const user = structuredClone(current);
  const report = { addedFoods: 0, skippedFoods: 0, replacedFoods: 0, renamedFoods: 0, addedMeals: 0, skippedMeals: 0, replacedMeals: 0, renamedMeals: 0 };
  const idMap = new Map();
  const reservedFoods = reserved.foods ?? new Set();
  const reservedMeals = reserved.meals ?? new Set();

  const take = (kind, list, item, reservedSet, rep) => {
    const key = normalize(item.name);
    const same = list.find((x) => x.id === item.id) ?? list.find((x) => normalize(x.name) === key);
    const clash = reservedSet.has(key);
    if (!same && !clash) { list.push(item); idMap.set(item.id, item.id); report[`added${rep}`] += 1; return; }
    const strat = clash && !same ? 'rename' : strategy;
    if (strat === 'keep') { idMap.set(item.id, same.id); report[`skipped${rep}`] += 1; }
    else if (strat === 'replace') { Object.assign(same, { ...item, id: same.id }); idMap.set(item.id, same.id); report[`replaced${rep}`] += 1; }
    else {
      const taken = new Set([...list.map((x) => normalize(x.name)), ...reservedSet]);
      const copy = { ...item, id: uid(kind), name: uniqueName(item.name, taken) };
      list.push(copy); idMap.set(item.id, copy.id); report[`renamed${rep}`] += 1;
    }
  };

  for (const f of incoming.foods) take('food', user.foods, f, reservedFoods, 'Foods');
  const remap = (id) => idMap.get(id) ?? id;
  for (const m of incoming.meals) take('meal', user.meals, { ...m, items: m.items.map(([id, g]) => [remap(id), g]) }, reservedMeals, 'Meals');

  // « Ma journée » et planning : suivent les repas renommés ; une sauvegarde qui n'en contient pas (null) ne remplace rien ;
  // en mode « garder l'existant », l'importé ne prend la place que d'une journée vide ou d'une absence de planning.
  // Les retouches de quantités suivent aussi les renommages (repas et aliments) ; la clé reste absente quand il n'y en avait pas. En mode
  // « garder l'existant », un repas importé peut être rabattu sur un repas de recette différente : la garde foodId de la lecture ignore alors
  // les retouches qui ne correspondent plus.
  const remapDayTweaks = (list) => list.map(([line, foodId, grams]) => [line, remap(foodId), grams]);
  if (incoming.day && (strategy !== 'keep' || !user.day?.items.length)) {
    user.day = { ...incoming.day, items: incoming.day.items.map((it) => ({ ...it, meal: remap(it.meal), ...(it.tweaks ? { tweaks: remapDayTweaks(it.tweaks) } : {}) })) };
  }
  // Les repas retirés (`removed`) suivent les repas renommés comme les repas du planning (`meals`).
  if (incoming.plan && (strategy !== 'keep' || !user.plan)) {
    const remapPairs = (list) => (list ?? []).map(([slot, id]) => [slot, remap(id)]);
    const remapPlanTweaks = (list) => list.map(([slot, id, line, foodId, grams]) => [slot, remap(id), line, remap(foodId), grams]);
    user.plan = { ...incoming.plan, days: incoming.plan.days.map((d) => ({ ...d, meals: remapPairs(d.meals), removed: remapPairs(d.removed), ...(d.tweaks ? { tweaks: remapPlanTweaks(d.tweaks) } : {}) })) };
  }

  // Semaine type : l'importée l'emporte quand elle est personnalisée ; en mode « garder l'existant », seulement si l'existante est celle d'origine.
  if (incoming.week && (strategy !== 'keep' || !user.week)) user.week = [...incoming.week];

  for (const [id, patch] of Object.entries(incoming.foodEdits)) if (strategy !== 'keep' || !(id in user.foodEdits)) user.foodEdits[id] = patch;
  user.deletedFoods = [...new Set([...user.deletedFoods, ...incoming.deletedFoods])];
  for (const [mealId, map] of Object.entries(incoming.replacements)) {
    const mapped = Object.fromEntries(Object.entries(map).map(([k, v]) => [k, remap(v)]));
    user.replacements[mealId] = strategy === 'keep' ? { ...mapped, ...(user.replacements[mealId] ?? {}) } : { ...(user.replacements[mealId] ?? {}), ...mapped };
  }
  for (const [k, v] of Object.entries(incoming.profile)) {
    const empty = user.profile[k] === null || user.profile[k] === '';
    const hasValue = v !== null && v !== '';
    if (hasValue && (empty || strategy !== 'keep')) user.profile[k] = v;
  }
  return { user, report };
}
