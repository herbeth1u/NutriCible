// scripts/validate/planner-config.js : config.planner, structure du tirage (seuils sur les calories actives, règles dures, variété, créneaux optionnels, tentatives).
// Entrées : config, les listes de config.json, les identifiants d'aliments et le collecteur d'erreurs.
// Sorties : checkPlannerConfig (suite : planner-tuning.js).
import { isNum, isObj } from './values.js';

/** Catégories des créneaux du Planificateur (src/planner/rules.js, `SLOT`) et créneaux optionnels dont `optionalLast.priority` fixe l'ordre. */
const SLOT_CATEGORIES = ['Petit-déjeuner', 'Déjeuner', 'Dîner', 'Collation', 'Récupération', "Pendant l'effort", 'Repas plaisir'];
const OPTIONAL = ['Collation', "Pendant l'effort"];

export function checkPlannerConfig(config, { cats, mtags, ftypes, foodIds }, { err }) {
  const pl = config.planner;
  for (const c of SLOT_CATEGORIES) if (!cats.includes(c)) err(`config.categories : catégorie « ${c} » manquante (créneau du Planificateur)`);
  const r = pl.rules ?? {};
  if (!ftypes.includes(r.legumeType)) err(`config.planner.rules.legumeType : type d'aliment « ${r.legumeType} » inconnu`);
  if (!Number.isInteger(r.minLegumeMeals) || r.minLegumeMeals < 0) err('config.planner.rules.minLegumeMeals : entier positif ou nul attendu');
  if (!mtags.includes(r.offalTag)) err(`config.planner.rules.offalTag : tag « ${r.offalTag} » inconnu`);
  if (!Number.isInteger(r.maxOffalPerWeek) || r.maxOffalPerWeek < 0) err('config.planner.rules.maxOffalPerWeek : entier positif ou nul attendu');
  if (!Number.isInteger(r.maxSalmonMeals) || r.maxSalmonMeals < 0) err('config.planner.rules.maxSalmonMeals : entier positif ou nul attendu');
  if (!r.salmonFoods?.length) err('config.planner.rules.salmonFoods : liste vide');
  if (!Array.isArray(r.salmonFoods)) err('config.planner.rules.salmonFoods : liste attendue');
  else for (const id of r.salmonFoods) if (!foodIds.has(id)) err(`config.planner.rules.salmonFoods : aliment « ${id} » inconnu`);
  const va = pl.variety;
  if (!isObj(va)) err('config.planner.variety : bloc { maxPerMeal, minDistinctShare, reuseWeight, ingredientAffinity } manquant');
  else {
    if (!Number.isInteger(va.maxPerMeal) || va.maxPerMeal < 1) err('config.planner.variety.maxPerMeal : entier ≥ 1 attendu');
    if (!isNum(va.minDistinctShare) || va.minDistinctShare < 0 || va.minDistinctShare > 1) err('config.planner.variety.minDistinctShare : entre 0 et 1 attendu');
    if (!isNum(va.reuseWeight) || va.reuseWeight <= 0) err('config.planner.variety.reuseWeight : nombre strictement positif attendu');
    if (!isNum(va.ingredientAffinity) || va.ingredientAffinity < 0) err('config.planner.variety.ingredientAffinity : nombre positif ou nul attendu');
  }
  const ol = pl.optionalLast;
  if (!isObj(ol)) err('config.planner.optionalLast : bloc { tol, priority } manquant');
  else {
    if (!isNum(ol.tol) || ol.tol < 0 || ol.tol > 1) err('config.planner.optionalLast.tol : nombre entre 0 et 1 attendu');
    const order = Array.isArray(ol.priority) ? ol.priority : null;
    if (!order || order.length !== new Set(order).size || order.length !== OPTIONAL.length || !OPTIONAL.every((n) => order.includes(n))) {
      err(`config.planner.optionalLast.priority : les créneaux optionnels (${OPTIONAL.join(', ')}), une fois chacun, attendus`);
    }
  }
  const kp = pl.keep;
  if (!isObj(kp)) err('config.planner.keep : bloc { factorMin, factorMax } manquant');
  else if (!isNum(kp.factorMin) || !isNum(kp.factorMax) || kp.factorMin <= 0 || kp.factorMin > 1 || kp.factorMax < 1) err('config.planner.keep : factorMin entre 0 (exclu) et 1, factorMax ≥ 1 attendus');
  const ba = pl.batch;
  if (!isObj(ba)) err('config.planner.batch : bloc { weekChance, maxPerWeek } manquant');
  else {
    if (!isNum(ba.weekChance) || ba.weekChance < 0 || ba.weekChance > 1) err('config.planner.batch.weekChance : nombre entre 0 et 1 attendu (probabilité qu\'une semaine tente un plat en plusieurs fois)');
    if (!Number.isInteger(ba.maxPerWeek) || ba.maxPerWeek < 0) err('config.planner.batch.maxPerWeek : entier positif ou nul attendu (0 désactive les plats en plusieurs fois)');
  }
  if (!isNum(pl.fallbackRestKcal) || pl.fallbackRestKcal <= 0) err('config.planner.fallbackRestKcal : nombre strictement positif attendu (kcal)');
  checkActivity(pl.activity, pl.tune?.bounds, err);
  if (!Number.isInteger(pl.attempts) || pl.attempts < 1) err('config.planner.attempts : entier ≥ 1 attendu');
  if (!isNum(pl.step) || pl.step <= 0 || pl.step > 0.5) err('config.planner.step : entre 0 (exclu) et 0,5 attendu');
}

/** Seuils de la sélection par calories actives (`planner.activity`). `bounds` : bornes de retouche de `planner.tune` (peut manquer : signalé ailleurs). */
function checkActivity(act, bounds, err) {
  if (!isObj(act)) { err('config.planner.activity : bloc { effort, recovery, longFrom, bigMealMinKcal } manquant'); return; }
  const { effort: e, recovery: r } = act;
  if (!isObj(e) || !isNum(e.optionalFrom) || e.optionalFrom < 0) err('config.planner.activity.effort.optionalFrom : nombre positif ou nul attendu');
  else if (!isNum(e.requiredFrom) || e.requiredFrom < e.optionalFrom) err('config.planner.activity.effort.requiredFrom : nombre ≥ optionalFrom attendu');
  if (isObj(e)) {
    if (!isNum(e.share) || e.share <= 0 || e.share > 2) err('config.planner.activity.effort.share : nombre entre 0 (exclu) et 2 attendu');
    if (!Number.isInteger(e.candidates) || e.candidates < 1) err('config.planner.activity.effort.candidates : entier ≥ 1 attendu');
  }
  if (!isObj(r)) err('config.planner.activity.recovery : bloc { carbShare, minCarbs, minProteinPerKg, tweak } manquant');
  else {
    if (!isNum(r.carbShare) || r.carbShare <= 0 || r.carbShare > 1) err('config.planner.activity.recovery.carbShare : nombre entre 0 (exclu) et 1 attendu');
    if (!isNum(r.minCarbs) || r.minCarbs <= 0) err('config.planner.activity.recovery.minCarbs : nombre strictement positif attendu (g)');
    if (!isNum(r.minProteinPerKg) || r.minProteinPerKg < 0) err('config.planner.activity.recovery.minProteinPerKg : nombre positif ou nul attendu');
    const t = r.tweak;
    const ok = isObj(t) && isNum(t.min) && isNum(t.max) && t.min > 0 && t.min <= 1 && t.max >= 1 && (!isObj(bounds) || (bounds.min <= t.min && t.max <= bounds.max));
    if (!ok) err('config.planner.activity.recovery.tweak : { min, max } attendu, avec bounds.min ≤ min ≤ 1 ≤ max ≤ bounds.max');
  }
  if (!isNum(act.longFrom) || act.longFrom <= 0) err('config.planner.activity.longFrom : nombre strictement positif attendu (kcal actives)');
  if (!isNum(act.bigMealMinKcal) || act.bigMealMinKcal <= 0) err('config.planner.activity.bigMealMinKcal : nombre strictement positif attendu (kcal)');
}
