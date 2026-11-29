// scripts/validate/planner-config.js : config.planner, structure du tirage (créneaux, contextes, règles dures, variété, créneaux optionnels, tentatives).
// Entrées : config, les listes de config.json, les identifiants d'aliments et le collecteur d'erreurs.
// Sorties : checkPlannerConfig (suite : planner-tuning.js).
import { isNum, isObj } from './values.js';

export function checkPlannerConfig(config, { cats, ctxs, mtags, ftypes, dayTypes, foodIds }, { err }) {
  const pl = config.planner;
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
}
