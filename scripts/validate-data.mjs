#!/usr/bin/env node
// scripts/validate-data.mjs
// Validation des fichiers de data/. Code de sortie 1 s'il y a au moins une erreur ;
// les avertissements (écart kcal/macros d'un aliment, par exemple) ne sont jamais bloquants.
// Utilisé par la CI (npm run validate) et par tests/data.test.mjs.

import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { kcalWarning, RAW_STATES } from '../src/calc.js';
import { isValidMonths } from '../src/season.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MACROS = ['kcal', 'protein', 'carbs', 'fat', 'fiber'];
const STORED_TOTAL_KEYS = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'totals', 'total', 'macros'];
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// Aucune donnée personnelle ne doit apparaître dans data/ (dépôt public) : champs de profil interdits.
const PERSONAL_KEYS = [
  'age', 'âge', 'ans', 'taille', 'height', 'heightcm', 'poids', 'weight', 'weightkg', 'weightmin', 'weightmax', 'weightminkg', 'weightmaxkg',
  'sexe', 'sex', 'genre', 'imc', 'bmi', 'bmr', 'metabolisme', 'métabolisme', 'tdee', 'profil', 'profile', 'resting', 'restingkcal', 'longactivekcal',
].map((k) => k.toLowerCase());

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const dup = (list) => list.filter((x, i) => list.indexOf(x) !== i);

function scanKeys(value, path, out) {
  if (Array.isArray(value)) value.forEach((v, i) => scanKeys(v, `${path}[${i}]`, out));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (PERSONAL_KEYS.includes(k.toLowerCase())) out.push(`${path}.${k} : champ de profil personnel interdit dans le dépôt`);
      scanKeys(v, `${path}.${k}`, out);
    }
  }
}

/** @returns {{errors:string[], warnings:string[]}} */
export function validateData({ foods, internal, meals, days, config }) {
  const errors = [];
  const warnings = [];
  const err = (m) => errors.push(m);

  // --- schemaVersion et absence de données personnelles
  for (const [name, d] of Object.entries({ foods, 'internal-ingredients': internal, meals, days, config })) {
    if (d?.schemaVersion !== 1) err(`${name}.json : schemaVersion absent ou différent de 1`);
    scanKeys(d, name, errors);
  }

  // --- config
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

  // --- ingrédients internes
  const internalIds = new Set();
  for (const i of internal.ingredients ?? []) {
    if (!SLUG.test(i.id) || !i.id.startsWith('i-')) err(`ingrédient interne « ${i.id} » : identifiant invalide (préfixe i- attendu)`);
    if (internalIds.has(i.id)) err(`ingrédient interne « ${i.id} » en double`);
    internalIds.add(i.id);
    for (const k of MACROS) if (!isNum(i.per100?.[k]) || i.per100[k] < 0) err(`ingrédient interne « ${i.id} » : ${k} invalide`);
  }

  // --- aliments
  const foodList = foods.foods ?? [];
  const foodIds = new Set(foodList.map((f) => f.id));
  const names = new Set();
  for (const f of foodList) {
    const where = `aliment « ${f.id} »`;
    if (!SLUG.test(f.id)) err(`${where} : identifiant invalide (slug attendu)`);
    if (typeof f.name !== 'string' || !f.name.trim()) err(`${where} : nom manquant`);
    else {
      if (/,/.test(f.name)) err(`${where} : le nom contient une virgule (séparateur de l'export Notion)`);
      const k = f.name.trim().toLowerCase();
      if (names.has(k)) err(`${where} : nom « ${f.name} » en double`);
      names.add(k);
    }
    if (!ftypes.includes(f.type)) err(`${where} : type « ${f.type} » absent de config.foodTypes`);
    if (f.season !== undefined && !seasonIds.includes(f.season)) err(`${where} : saison « ${f.season} » inconnue`);
    if (f.months !== undefined) {
      if (!isValidMonths(f.months)) err(`aliment « ${f.id} » : months invalide (attendu : mois 1–12 triés, plage cyclique contiguë, jamais les 12)`);
      if (f.season === undefined) err(`aliment « ${f.id} » : months exige une saison`);
    }
    if (f.unit !== undefined && !['g', 'ml'].includes(f.unit)) err(`${where} : unité « ${f.unit} » invalide`);
    if (f.portion !== undefined && (!f.portion.label || !isNum(f.portion.g) || f.portion.g <= 0)) err(`${where} : portion usuelle invalide`);
    for (const k of STORED_TOTAL_KEYS) if (k in f) err(`${where} : champ « ${k} » interdit (valeurs pour 100 g dans per100)`);
    if (f.coef !== undefined) {
      if (!isNum(f.coef) || f.coef <= 0 || f.coef > 6) err(`${where} : coefficient cuit/cru invalide`);
      if (f.state !== 'cuit' && !RAW_STATES.includes(f.state)) err(`${where} : un aliment ⇄ doit avoir l'état de référence « cru », « cuit » ou « surgelé »`);
      if (f.weigh !== undefined && f.weigh !== 'cru' && f.weigh !== 'cuit') err(`${where} : état de pesée invalide`);
    }
    if (Array.isArray(f.recipe)) {
      for (const [id, g] of f.recipe) {
        if (!internalIds.has(id) && !foodIds.has(id)) err(`${where} : ingrédient de recette « ${id} » inconnu`);
        if (!isNum(g) || g <= 0) err(`${where} : quantité invalide pour « ${id} »`);
      }
    } else {
      for (const k of MACROS) if (!isNum(f.per100?.[k]) || f.per100[k] < 0) err(`${where} : per100.${k} invalide`);
      const w = kcalWarning(f.per100 ?? {}, config, f);
      if (w) warnings.push(`${where} : kcal (${f.per100.kcal}) à ${Math.round(w.rel * 100)} % de l'attendu d'après les macros (${w.expected})`);
    }
  }
  for (const i of internal.ingredients ?? []) {
    const w = kcalWarning(i.per100, config, i);
    if (w) warnings.push(`ingrédient interne « ${i.id} » : kcal à ${Math.round(w.rel * 100)} % de l'attendu d'après les macros`);
  }

  // --- repas
  const mealList = meals.meals ?? [];
  const mealIds = new Set();
  const mealNames = new Set();
  for (const m of mealList) {
    const where = `repas « ${m.id} »`;
    if (!SLUG.test(m.id)) err(`${where} : identifiant invalide`);
    if (mealIds.has(m.id)) err(`${where} : identifiant en double`);
    mealIds.add(m.id);
    const nk = String(m.name ?? '').trim().toLowerCase();
    if (!nk) err(`${where} : nom manquant`);
    if (mealNames.has(nk)) err(`${where} : nom « ${m.name} » en double`);
    mealNames.add(nk);
    if (!cats.includes(m.category)) err(`${where} : catégorie « ${m.category} » inconnue`);
    if (!Array.isArray(m.contexts) || !m.contexts.length) err(`${where} : au moins un contexte attendu`);
    for (const c of m.contexts ?? []) if (!ctxs.includes(c)) err(`${where} : contexte « ${c} » inconnu`);
    for (const t of m.tags ?? []) if (!mtags.includes(t)) err(`${where} : tag manuel « ${t} » inconnu`);
    for (const k of STORED_TOTAL_KEYS) if (k in m) err(`${where} : total stocké interdit (« ${k} ») : tout est calculé à la volée`);
    if (m.time !== undefined && (!isNum(m.time) || m.time < 0)) err(`${where} : temps invalide`);
    if (typeof m.prep !== 'string' || !m.prep.trim()) err(`${where} : préparation manquante`);
    if (typeof m.variant !== 'string' || !m.variant.trim()) err(`${where} : variante manquante`);
    if (m.cheat) {
      for (const k of MACROS) if (!isNum(m.cheat[k]) || m.cheat[k] < 0) err(`${where} : bloc cheat meal, ${k} invalide`);
      if (m.items?.length || m.internal?.length) err(`${where} : un cheat meal est un bloc unique, sans aliments de la table`);
    } else if (!m.items?.length && !m.internal?.length) err(`${where} : aucun aliment`);
    for (const [id, g] of m.items ?? []) {
      if (!foodIds.has(id)) err(`${where} : aliment « ${id} » inconnu`);
      if (!isNum(g) || g <= 0) err(`${where} : quantité invalide pour « ${id} »`);
    }
    for (const [id, g] of m.internal ?? []) {
      if (!internalIds.has(id)) err(`${where} : ingrédient interne « ${id} » inconnu`);
      if (!isNum(g) || g <= 0) err(`${where} : quantité invalide pour « ${id} »`);
    }
  }

  // --- journées types
  const dayList = days.days ?? [];
  const dayIds = new Set();
  for (const d of dayList) {
    const where = `journée « ${d.id} »`;
    if (dayIds.has(d.id)) err(`${where} : identifiant en double`);
    dayIds.add(d.id);
    if (!dayTypes.some((t) => t.id === d.dayType)) err(`${where} : type de journée « ${d.dayType} » inconnu`);
    if (!d.items?.length) err(`${where} : aucun repas`);
    for (const [id, factor] of d.items ?? []) {
      if (!mealIds.has(id)) err(`${where} : repas « ${id} » inconnu`);
      if (!isNum(factor) || factor <= 0 || factor > 3) err(`${where} : facteur de portion invalide pour « ${id} »`);
    }
  }
  // Une seule journée type par type de journée : le lien journée → type (semaine type, kcal de référence du planificateur) le suppose.
  for (const t of dayTypes) {
    const n = dayList.filter((d) => d.dayType === t.id).length;
    if (n === 0) err(`type de journée « ${t.id} » : aucune journée type (une seule attendue)`);
    else if (n > 1) err(`type de journée « ${t.id} » : ${n} journées types (une seule attendue)`);
  }
  if (!Array.isArray(days.week) || days.week.length !== 7) err('days.json : la semaine type doit contenir 7 jours');
  for (const w of days.week ?? []) if (!dayIds.has(w.day)) err(`semaine type : journée « ${w.day} » inconnue`);

  // --- planificateur de semaine (config.planner)
  const pl = config.planner;
  if (!pl) err('config : bloc « planner » manquant');
  else {
    const dayTypeIds = dayTypes.map((d) => d.id);
    const outingIds = (config.outings ?? []).map((o) => o.id);
    for (const key of ['rest', 'outing']) if (!pl.slots?.[key]) err(`config.planner.slots : liste « ${key} » manquante`);
    for (const [key, list] of Object.entries(pl.slots ?? {})) {
      if (key !== 'rest' && key !== 'outing' && !dayTypeIds.includes(key)) err(`config.planner.slots : « ${key} » n'est ni « rest », ni « outing », ni un type de journée`);
      if (!Array.isArray(list) || !list.length) err(`config.planner.slots.${key} : liste vide`);
      for (const c of list ?? []) if (!cats.includes(c)) err(`config.planner.slots.${key} : catégorie « ${c} » inconnue`);
    }
    for (const id of dayTypeIds) {
      const list = pl.contexts?.[id];
      if (!Array.isArray(list) || !list.length) err(`config.planner.contexts : contextes manquants pour le type de journée « ${id} »`);
      for (const c of list ?? []) if (!ctxs.includes(c)) err(`config.planner.contexts.${id} : contexte « ${c} » inconnu`);
    }
    for (const id of Object.keys(pl.contexts ?? {})) if (!dayTypeIds.includes(id)) err(`config.planner.contexts : type de journée « ${id} » inconnu`);
    for (const id of pl.fixedDayTypes ?? []) if (!dayTypeIds.includes(id)) err(`config.planner.fixedDayTypes : type de journée « ${id} » inconnu`);
    const r = pl.rules ?? {};
    if (!ftypes.includes(r.legumeType)) err(`config.planner.rules.legumeType : type d'aliment « ${r.legumeType} » inconnu`);
    if (!Number.isInteger(r.minLegumeMeals) || r.minLegumeMeals < 0) err('config.planner.rules.minLegumeMeals : entier positif ou nul attendu');
    if (!mtags.includes(r.offalTag)) err(`config.planner.rules.offalTag : tag « ${r.offalTag} » inconnu`);
    if (!Number.isInteger(r.maxOffalPerWeek) || r.maxOffalPerWeek < 0) err('config.planner.rules.maxOffalPerWeek : entier positif ou nul attendu');
    if (!r.salmonFoods?.length) err('config.planner.rules.salmonFoods : liste vide');
    for (const [label, list] of Object.entries({ 'salmonFoods': r.salmonFoods, 'milkCocoa.milk': r.milkCocoa?.milk, 'milkCocoa.cocoa': r.milkCocoa?.cocoa })) {
      if (!Array.isArray(list)) { err(`config.planner.rules.${label} : liste attendue`); continue; }
      for (const id of list) if (!foodIds.has(id)) err(`config.planner.rules.${label} : aliment « ${id} » inconnu`);
    }
    for (const o of r.milkCocoa?.outings ?? []) if (!outingIds.includes(o)) err(`config.planner.rules.milkCocoa.outings : sortie « ${o} » inconnue`);
    const va = pl.variety;
    if (!isObj(va)) err('config.planner.variety : bloc { maxPerMeal, minDistinctShare, reuseWeight, ingredientAffinity } manquant');
    else {
      if (!Number.isInteger(va.maxPerMeal) || va.maxPerMeal < 1) err('config.planner.variety.maxPerMeal : entier ≥ 1 attendu');
      if (!isNum(va.minDistinctShare) || va.minDistinctShare < 0 || va.minDistinctShare > 1) err('config.planner.variety.minDistinctShare : entre 0 et 1 attendu');
      if (!isNum(va.reuseWeight) || va.reuseWeight <= 0) err('config.planner.variety.reuseWeight : nombre strictement positif attendu');
      if (!isNum(va.ingredientAffinity) || va.ingredientAffinity < 0) err('config.planner.variety.ingredientAffinity : nombre positif ou nul attendu');
    }
    const op = pl.optional;
    if (!isObj(op)) err('config.planner.optional : bloc { créneau: "all" ou liste de sorties } manquant');
    else {
      const planned = new Set(Object.values(pl.slots ?? {}).flat());
      for (const [slot, rule] of Object.entries(op)) {
        if (!planned.has(slot)) err(`config.planner.optional : créneau « ${slot} » absent de config.planner.slots`);
        if (rule === 'all') continue;
        if (!Array.isArray(rule) || !rule.length) err(`config.planner.optional.${slot} : « all » ou liste non vide de sorties attendue`);
        else for (const o of rule) if (!outingIds.includes(o)) err(`config.planner.optional.${slot} : sortie « ${o} » inconnue`);
      }
    }
    const ol = pl.optionalLast;
    if (!isObj(ol)) err('config.planner.optionalLast : bloc { tol, priority } manquant');
    else {
      if (!isNum(ol.tol) || ol.tol < 0 || ol.tol > 1) err('config.planner.optionalLast.tol : nombre entre 0 et 1 attendu');
      const names = Object.keys(isObj(op) ? op : {});
      const order = Array.isArray(ol.priority) ? ol.priority : null;
      if (!order || order.length !== new Set(order).size || order.length !== names.length || !names.every((n) => order.includes(n))) {
        err('config.planner.optionalLast.priority : liste des créneaux de config.planner.optional, une fois chacun, attendue');
      }
    }
    if (!Number.isInteger(pl.attempts) || pl.attempts < 1) err('config.planner.attempts : entier ≥ 1 attendu');
    if (!isNum(pl.floor) || pl.floor <= 0 || pl.floor > 1) err('config.planner.floor : entre 0 (exclu) et 1 attendu');
    if (!isNum(pl.step) || pl.step <= 0 || pl.step > 0.5) err('config.planner.step : entre 0 (exclu) et 0,5 attendu');
    // ajustements de portions (curseurs du planificateur) : plages autour de ×1, pas distinct de `step` (facteur calculé)
    const adj = pl.adjust;
    if (!isObj(adj)) err('config.planner.adjust : bloc { week, day, step } manquant');
    else {
      for (const k of ['week', 'day']) {
        const r = adj[k];
        if (!isObj(r) || !isNum(r.min) || !isNum(r.max) || !(r.min > 0 && r.min <= 1 && r.max >= 1)) err(`config.planner.adjust.${k} : { min, max } attendu, avec 0 < min ≤ 1 ≤ max`);
      }
      if (!isNum(adj.step) || adj.step <= 0 || adj.step > 0.5) err('config.planner.adjust.step : entre 0 (exclu) et 0,5 attendu');
    }
    // remplacement d'un repas (fenêtre ⇄ du planificateur) : nombre de suggestions, de résultats de recherche et poids de la distance
    const sw = pl.swap;
    if (!isObj(sw)) err('config.planner.swap : bloc { limit, searchLimit, weights } manquant');
    else {
      for (const k of ['limit', 'searchLimit']) if (!Number.isInteger(sw[k]) || sw[k] < 1) err(`config.planner.swap.${k} : entier ≥ 1 attendu`);
      const wts = sw.weights;
      if (!isObj(wts)) err('config.planner.swap.weights : { kcal, protein, carbs } attendu');
      else {
        for (const k of ['kcal', 'protein', 'carbs']) if (!isNum(wts[k]) || wts[k] < 0) err(`config.planner.swap.weights.${k} : nombre positif ou nul attendu`);
        if (['kcal', 'protein', 'carbs'].every((k) => !(wts[k] > 0))) err('config.planner.swap.weights : au moins un poids doit être strictement positif');
      }
    }
    for (const k of ['gapWarning', 'balanceTolerance']) if (!isNum(pl[k]) || pl[k] <= 0) err(`config.planner.${k} : nombre positif attendu`);
    for (const k of ['protein', 'fiber']) if (!isNum(pl.score?.[k]) || pl.score[k] < 0) err(`config.planner.score.${k} : nombre positif ou nul attendu`);
    // retouche des quantités (après le tirage) : plafond de lignes, bornes, seuils bleu/jaune, catégories exclues, poids du coût et règles par type d'aliment
    const tn = pl.tune;
    if (!isObj(tn)) err('config.planner.tune : bloc { enabled, maxTweaks, maxIterations, bounds, major, excludeCategories, weights, types } manquant');
    else {
      if (typeof tn.enabled !== 'boolean') err('config.planner.tune.enabled : booléen attendu');
      if (!Number.isInteger(tn.maxTweaks) || tn.maxTweaks < 1 || tn.maxTweaks > 5) err('config.planner.tune.maxTweaks : entier entre 1 et 5 attendu');
      if (!Number.isInteger(tn.maxIterations) || tn.maxIterations < 1) err('config.planner.tune.maxIterations : entier ≥ 1 attendu');
      const range = (r) => isObj(r) && isNum(r.min) && isNum(r.max);
      const bounds = tn.bounds;
      const boundsOk = range(bounds) && bounds.min > 0 && bounds.min <= 1 && bounds.max >= 1;
      if (!boundsOk) err('config.planner.tune.bounds : { min, max } attendu, avec 0 < min ≤ 1 ≤ max');
      const major = tn.major;
      if (!range(major) || !(major.min <= 1 && major.max >= 1) || (boundsOk && !(bounds.min <= major.min && major.max <= bounds.max))) err('config.planner.tune.major : { min, max } attendu, avec bounds.min ≤ major.min ≤ 1 ≤ major.max ≤ bounds.max');
      if (!Array.isArray(tn.excludeCategories)) err('config.planner.tune.excludeCategories : tableau de catégories attendu');
      else for (const c of tn.excludeCategories) if (typeof c !== 'string' || !cats.includes(c)) err(`config.planner.tune.excludeCategories : catégorie « ${c} » inconnue`);
      const wts = tn.weights;
      if (!isObj(wts)) err('config.planner.tune.weights : { kcal, protein, carbs, fat, fiber, reg } attendu');
      else {
        for (const k of ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'reg']) if (!isNum(wts[k]) || wts[k] < 0) err(`config.planner.tune.weights.${k} : nombre positif ou nul attendu`);
        for (const k of ['kcal', 'protein']) if (isNum(wts[k]) && !(wts[k] > 0)) err(`config.planner.tune.weights.${k} : nombre strictement positif attendu`);
      }
      const types = tn.types;
      if (!isObj(types) || !Object.keys(types).length) err('config.planner.tune.types : au moins un type d\'aliment attendu');
      else {
        const usedTypes = new Set(mealList.flatMap((m) => (m.items ?? []).map(([id]) => foodList.find((f) => f.id === id)?.type)));
        for (const [type, rule] of Object.entries(types)) {
          if (!ftypes.includes(type)) err(`config.planner.tune.types : type d'aliment « ${type} » inconnu`);
          else if (!usedTypes.has(type)) warnings.push(`config.planner.tune.types : aucun aliment de type « ${type} » dans un repas du recueil (règle inutile)`);
          if (!isObj(rule) || !isNum(rule.step) || rule.step <= 0) { err(`config.planner.tune.types.${type}.step : nombre strictement positif attendu`); continue; }
          if (!isNum(rule.min) || !isNum(rule.max) || !(rule.min <= 1 && rule.max >= 1) || (boundsOk && !(bounds.min <= rule.min && rule.max <= bounds.max))) err(`config.planner.tune.types.${type} : { min, max } attendu, avec bounds.min ≤ min ≤ 1 ≤ max ≤ bounds.max`);
        }
      }
    }
  }

  return { errors, warnings };
}

export async function loadData(root = ROOT) {
  const read = async (n) => JSON.parse(await readFile(join(root, 'data', `${n}.json`), 'utf8'));
  const [foods, internal, meals, days, config] = await Promise.all(['foods', 'internal-ingredients', 'meals', 'days', 'config'].map(read));
  return { foods, internal, meals, days, config };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const data = await loadData();
    const { errors, warnings } = validateData(data);
    for (const w of warnings) console.warn(`⚠ ${w}`);
    for (const e of errors) console.error(`✗ ${e}`);
    console.log(`${data.foods.foods.length} aliments, ${data.meals.meals.length} repas, ${data.days.days.length} journées types : ${errors.length} erreur(s), ${warnings.length} avertissement(s).`);
    process.exit(errors.length ? 1 : 0);
  } catch (e) {
    console.error(`✗ Impossible de lire les données : ${e.message}`);
    process.exit(1);
  }
}
