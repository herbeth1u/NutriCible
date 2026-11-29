// src/store/init.js — chargement des données et relecture du stockage ; les observateurs (watch) qui enregistrent l'état restent ici.
// Entrées : les fichiers de data/ (via `load`, par défaut fetch), le stockage (storage.js) ; state.
// Sorties : init (renseigne state.base, state.user, state.day, state.plan, state.ui, puis state.ready ; ou state.error).

import { watch } from '../vue.js';
import { loadAssembled } from '../data-loader.js';
import { migrateLocal, sanitizeUser } from '../backup.js';
import { sanitizeDay } from '../day.js';
import { sanitizePlan } from '../planner.js';
import { sanitizeFilters, sanitizeFoodFilters, sanitizeMonth, sanitizeTab } from '../prefs.js';
import { normalizeUserWeek } from '../week.js';
import { readKey, writeKey } from './storage.js';
import { state } from './state.js';
import { foodIdx } from './derived.js';
import { applyTheme } from './ui.js';

const FORMAT_VERSION = 1;
const USER_KEYS = ['profile', 'meals', 'foods', 'foodEdits', 'deletedFoods', 'replacements', 'week'];

// Une écriture refusée (quota, mode privé) ne coupe rien : l'appli reste utilisable en mémoire, et `state.storageOk` le signale.
const persist = (k, v) => { if (!writeKey(k, v)) state.storageOk = false; };

const fetchJson = (file) => fetch(`./data/${file}`, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(`data/${file} : HTTP ${r.status}`); return r.json(); });

const readDay = () => sanitizeDay(readKey('day', null), (state.base.config?.dayTypes ?? []).map((t) => t.id), { maxTweaks: state.base.config?.planner?.tune?.maxTweaks });

export async function init(load = fetchJson) {
  try {
    const { foods: fj, internal, meals: mj, days, config: cfg } = await loadAssembled(load);
    migrateLocal({ get: (k) => readKey(k, undefined), set: persist }); // données d'un ancien format (référence « cuit » du recueil) converties avant toute relecture
    state.base = { foods: fj.foods, internal: internal.ingredients, meals: mj.meals, days: days.days, week: days.week, config: cfg };
    const { day: _day, plan: _plan, ...stored } = sanitizeUser(Object.fromEntries(USER_KEYS.map((k) => [k, readKey(k, undefined)])));
    state.user = stored;
    state.user.week = normalizeUserWeek(state.base.week, state.user.week, state.base.days.map((d) => d.id)); // identifiants revalidés : days.json a pu changer
    state.day = readDay();
    state.plan = sanitizePlan(readKey('plan', null), { dayTypeIds: cfg.dayTypes.map((t) => t.id), adjust: cfg.planner?.adjust, maxTweaks: cfg.planner?.tune?.maxTweaks });
    // Préférences d'interface : revalidées à la lecture (le contenu de data/ ou les aliments ont pu changer).
    Object.assign(state.ui.filters, sanitizeFilters(readKey('filters', null), { config: cfg, foodIds: [...foodIdx.value.keys()] }));
    Object.assign(state.ui.foodFilters, sanitizeFoodFilters(readKey('foodFilters', null), cfg));
    state.ui.tab = sanitizeTab(readKey('tab', null));
    state.ui.month = sanitizeMonth(readKey('month', null)); // forçage du mois du Planificateur (null = mois de l'horloge)
    state.theme = ['light', 'dark'].includes(readKey('theme', 'auto')) ? readKey('theme', 'auto') : 'auto';
    applyTheme();
    persist('format', FORMAT_VERSION);
    for (const k of USER_KEYS) watch(() => state.user[k], (v) => persist(k, v), { deep: true });
    watch(() => state.day, (v) => persist('day', v), { deep: true });
    watch(() => state.plan, (v) => persist('plan', v), { deep: true });
    watch(() => state.ui.filters, (v) => persist('filters', v), { deep: true });
    watch(() => state.ui.foodFilters, (v) => persist('foodFilters', v), { deep: true });
    watch(() => state.ui.tab, (v) => persist('tab', v));
    watch(() => state.ui.month, (v) => persist('month', v));
    watch(() => state.theme, (v) => { persist('theme', v); applyTheme(); });
    state.ready = true;
  } catch (e) {
    state.error = `Impossible de charger les données (${e.message}). Ouvre le site via GitHub Pages ou un serveur local (voir le README).`;
  }
}
