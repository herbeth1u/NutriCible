// scripts/validate/foods.js : ingrédients internes et aliments (identifiants, noms, macros pour 100 g, saisons, recettes).
// Entrées : foods, internal, config, les listes de config.json et le collecteur d'erreurs et d'avertissements.
// Sorties : checkFoods, qui rend les identifiants d'ingrédients internes et d'aliments.
import { kcalWarning, RAW_STATES } from '../../src/calc.js';
import { isValidMonths } from '../../src/season.js';
import { MACROS, STORED_TOTAL_KEYS, SLUG, fold, isNum } from './values.js';

const COURT_FORMS_MAX = 4;
const COURT_FORM_MAX = 60;

/** Règles 1 à 5 de 6.2 pour le champ `court` d'un aliment (formes séparées par |). Rend sa forme canonique (court, sinon name) pour l'unicité entre aliments. */
function checkCourt(f, where, err) {
  if (f.court === undefined) return typeof f.name === 'string' ? f.name : null;
  if (typeof f.court !== 'string' || !f.court.trim()) { err(`${where} : court doit être une chaîne non vide`); return typeof f.name === 'string' ? f.name : null; }
  if (/[\r\n]/.test(f.court)) err(`${where} : court contient un saut de ligne`);
  const forms = f.court.split('|').map((x) => x.trim());
  if (forms.length > COURT_FORMS_MAX) err(`${where} : court a ${forms.length} formes (au plus ${COURT_FORMS_MAX})`);
  const seen = new Set();
  for (const form of forms) {
    if (!form || form.length > COURT_FORM_MAX) err(`${where} : court, forme « ${form} » de ${form.length} caractère(s) (1 à ${COURT_FORM_MAX} attendus)`);
    if (/,/.test(form)) err(`${where} : court, forme « ${form} » avec une virgule (séparateur de l'export Notion)`);
    if (seen.has(fold(form))) err(`${where} : court, forme « ${form} » en double`);
    seen.add(fold(form));
  }
  return forms[0] || null;
}

/** @returns {{internalIds, foodList, foodIds}} */
export function checkFoods({ foods, internal, config }, { ftypes, seasonIds }, { err, warnings }) {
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
  const canons = new Map(); // forme canonique (après fold) → identifiant de l'aliment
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
    const canon = checkCourt(f, where, err);
    if (canon) {
      const k = fold(canon);
      if (canons.has(k)) err(`${where} : la forme canonique « ${canon} » est déjà celle de l'aliment « ${canons.get(k)} »`);
      else canons.set(k, f.id);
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
  return { internalIds, foodList, foodIds };
}
