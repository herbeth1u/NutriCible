// src/backup/migrations.js — format courant de la sauvegarde, migrations successives et migration des données du stockage local.
// Entrées : des données ou un fichier lus (forme quelconque), un accès clé-valeur au stockage pour migrateLocal.
// Sorties : FORMAT, MIGRATIONS, RAW_REFERENCE, toRawReference, dropMealContexts, DAY_TABLE, toActiveCheat, migrateData, migrate, STORED_KEYS, migrateLocal.
// Pour faire évoluer le format : incrémenter FORMAT et ajouter une migration (n → n+1) dans MIGRATIONS.

import { isObj, num } from './sanitize.js';

// Format 2 : la sauvegarde contient aussi « Ma journée » (`day`) et le planning de la semaine (`plan`).
// `day` et `plan` valent null quand la sauvegarde n'en contient pas (fichier de format 1, ou pas de planning généré) : rien à restaurer.
// Format 3 : et la semaine type choisie dans « Cibles et hypothèses » (`week` : 7 identifiants de journées types, ou null = semaine d'origine de data/days.json).
// Format 4 : retouches de quantités (`plan.days[].tweaks` et `day.items[].tweaks`), absentes des fichiers de format 3 : aucune retouche.
// Un fichier de format 4 ouvert par une version plus ancienne est refusé (« version plus récente ») au lieu d'être lu en perdant les retouches.
// Format 5 : l'état de référence des aliments ⇄ du recueil (légumes frais, féculents, légumineuses sèches) passe de « cuit » à « cru » : valeurs pour 100 g
// de cru et quantités en cru dans les repas perso, les modifications de valeurs d'un aliment du recueil et les retouches (voir RAW_REFERENCE, migration 4 → 5).
// Format 6 : champ `months` (fenêtre de mois) des aliments perso et des retouches d'aliments, absent des fichiers de format 5 : aucune transformation (migration 5 → 6).
// Un fichier de format 6 ouvert par une version plus ancienne est refusé (« version plus récente ») au lieu d'être lu en perdant les fenêtres.
// Format 7 : fin des catégories de repas : le champ `contexts` des repas perso disparaît (migration 6 → 7, `dropMealContexts`) ; rien d'autre ne change.
// Un fichier de format 7 ouvert par une version plus ancienne est refusé (« version plus récente ») au lieu d'être lu avec des repas sans contexte.
// Format 8 : nouveau modèle de journée : un jour porte { active, cheat } (calories actives et case cheat meal) au lieu d'un type de journée
// (semaine type `week`, « Ma journée » `day`, planning `plan` en version 2, profil `activeShortcuts` à la place de `longActiveKcal` : migration 7 → 8, `toActiveCheat`).
// Un fichier de format 8 ouvert par une version plus ancienne est refusé (« version plus récente ») au lieu d'être lu avec des journées sans type.
export const FORMAT = 8;

/** Migrations successives : MIGRATIONS[n] transforme les données du format n vers n + 1. */
export const MIGRATIONS = {
  0: (d) => ({ ...d, replacements: d?.replacements ?? {} }),
  1: (d) => ({ ...d, day: d?.day ?? null, plan: d?.plan ?? null }), // « Ma journée » et planning : absents des sauvegardes de format 1
  2: (d) => ({ ...d, week: d?.week ?? null }), // semaine type personnalisée : absente des sauvegardes de format 2 (semaine d'origine)
  3: (d) => d, // format 4 : retouches de quantités, plan.days[].tweaks et day.items[].tweaks, absentes des fichiers de format 3 : aucune retouche
  4: (d) => toRawReference(d), // format 5 : référence « cru » pour les aliments du recueil qui étaient en « cuit » (quantités et valeurs à convertir)
  5: (d) => d, // format 6 : champ months des aliments et des retouches, absent des fichiers de format 5 : aucune transformation
  6: (d) => dropMealContexts(d), // format 7 : plus de contextes sur les repas perso
  7: (d) => toActiveCheat(d), // format 8 : jour { active, cheat } (semaine, « Ma journée », planning v2) et raccourcis de calories actives du profil
};

// ------------------------------------------------------------------ format 8 : jour { active, cheat }
/**
 * Table de conversion figée type de journée → { active, cheat } (migration 7 → 8). Elle ne dépend pas de config.json, qui changera : les types de
 * journée n'existent plus après cette migration. `longue` : calories actives du profil (`longActiveKcal`) s'il est > 0, sinon LONG_DEFAULT.
 */
export const DAY_TABLE = Object.freeze({
  repos: { active: 0, cheat: false },
  courte: { active: 375, cheat: false },
  moyenne: { active: 1125, cheat: false },
  longue: null, // calories actives du profil
  dimanche: { active: 0, cheat: false },
  'veille-longue': { active: 0, cheat: false },
  cheat: { active: 375, cheat: true },
  'veille-plaisir': { active: 375, cheat: false },
  'lendemain-plaisir': { active: 375, cheat: false },
});
const LONG_DEFAULT = 1500;
/** Semaine type d'origine au moment du passage (data/days.json du lot 3) : repli d'un identifiant inconnu, au même rang. */
const DEFAULT_WEEK = Object.freeze([
  { active: 375, cheat: false }, { active: 375, cheat: false }, { active: 375, cheat: true }, { active: 375, cheat: false },
  { active: 0, cheat: false }, { active: 1500, cheat: false }, { active: 0, cheat: false },
]);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const pos = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;

/** { active, cheat } d'un type de journée (`long` : calories actives de la sortie longue) ; `fallback` quand le type est inconnu. */
function dayOf(type, long, fallback) {
  if (typeof type !== 'string' || !own(DAY_TABLE, type)) return { ...fallback };
  return DAY_TABLE[type] === null ? { active: long, cheat: false } : { ...DAY_TABLE[type] };
}

/** Remplace la clé `dayType` d'un objet par `active` et `cheat`, à la même place (l'ordre des autres clés ne change pas). */
function withActiveCheat(o, long, fallback) {
  const { active, cheat } = dayOf(o.dayType, long, fallback);
  const out = {};
  for (const [k, v] of Object.entries(o)) { if (k === 'dayType') { out.active = active; out.cheat = cheat; } else out[k] = v; }
  return out;
}

/**
 * Migration 7 → 8, sur des données non relues (forme quelconque), selon DAY_TABLE : ne touche que ce qu'elle reconnaît ; idempotente.
 * - week : 7 identifiants `j-<type>` → 7 { active, cheat } (identifiant inconnu : entrée d'origine du même rang) ; null reste null ;
 * - day : `dayType` → `active`, `cheat` ; null reste null ;
 * - plan : chaque `days[].dayType` → `active`, `cheat` (type inconnu : 375 sans cheat), `v` = 2 ; graines, repas, retraits et retouches inchangés ;
 * - profile : `longActiveKcal` → `activeShortcuts` [null, null, null, longActiveKcal] (tous null s'il est absent ou nul), `longActiveKcal` supprimé.
 */
export function toActiveCheat(d) {
  if (!isObj(d)) return d;
  const out = { ...d };
  const long = isObj(d.profile) && pos(d.profile.longActiveKcal) ? d.profile.longActiveKcal : LONG_DEFAULT;
  if (Array.isArray(d.week)) out.week = d.week.map((w, i) => (typeof w === 'string' ? dayOf(w.startsWith('j-') ? w.slice(2) : w, long, DEFAULT_WEEK[i] ?? DEFAULT_WEEK[0]) : w));
  if (isObj(d.day) && own(d.day, 'dayType')) out.day = withActiveCheat(d.day, long, { active: 0, cheat: false });
  if (isObj(d.plan)) {
    out.plan = { ...d.plan, v: 2 };
    if (Array.isArray(d.plan.days)) out.plan.days = d.plan.days.map((day) => (isObj(day) && own(day, 'dayType') ? withActiveCheat(day, long, { active: 375, cheat: false }) : day));
  }
  if (isObj(d.profile) && (own(d.profile, 'longActiveKcal') || !own(d.profile, 'activeShortcuts'))) {
    const { longActiveKcal, ...rest } = d.profile;
    out.profile = { ...rest, activeShortcuts: Array.isArray(d.profile.activeShortcuts) ? d.profile.activeShortcuts : [null, null, null, pos(longActiveKcal) ? longActiveKcal : null] };
  }
  return out;
}

// ------------------------------------------------------------------ format 7 : plus de contextes de repas
/** Migration 6 → 7, sur des données non relues (forme quelconque) : retire `contexts` de chaque repas perso ; tout le reste passe tel quel. */
export function dropMealContexts(d) {
  if (!isObj(d) || !Array.isArray(d.meals)) return d;
  return { ...d, meals: d.meals.map((m) => { if (!isObj(m) || !('contexts' in m)) return m; const { contexts, ...rest } = m; return rest; }) };
}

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
