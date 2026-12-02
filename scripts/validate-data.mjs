#!/usr/bin/env node
// scripts/validate-data.mjs
// Validation des fichiers de data/ : lanceur des contrôles de scripts/validate/ (index : scripts/validate/README.md).
// Code de sortie 1 s'il y a au moins une erreur ; les avertissements (écart kcal/macros d'un aliment, par exemple) ne sont jamais bloquants.
// Utilisé par la CI (npm run validate) et par les tests de tests/data/ et tests/planner/ (validateData, loadData).

import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadAssembled } from '../src/data-loader.js';
import { checkPrivacy } from './validate/privacy.js';
import { checkConfig } from './validate/config.js';
import { checkBalanceConfig } from './validate/balance-config.js';
import { checkVariantsConfig } from './validate/variants-config.js';
import { checkAiConfig } from './validate/ai-config.js';
import { checkFoods } from './validate/foods.js';
import { checkMeals } from './validate/meals.js';
import { checkDays } from './validate/days.js';
import { checkPlannerConfig } from './validate/planner-config.js';
import { checkPlannerTuning } from './validate/planner-tuning.js';
import { validateManifestAt } from './validate/manifest.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** @returns {{errors:string[], warnings:string[]}} */
export function validateData({ foods, internal, meals, days, config }) {
  const errors = [];
  const warnings = [];
  const out = { errors, warnings, err: (m) => errors.push(m) };

  checkPrivacy({ foods, 'internal-ingredients': internal, meals, days, config }, out);
  const lists = checkConfig(config, out);
  checkBalanceConfig(config, out);
  checkVariantsConfig(config, out);
  checkAiConfig(config, out);
  const { internalIds, foodList, foodIds } = checkFoods({ foods, internal, config }, lists, out);
  const { mealList, mealIds } = checkMeals({ meals }, { ...lists, foodIds, internalIds }, out);
  checkDays({ days }, config, out);
  if (!config.planner) out.err('config : bloc « planner » manquant');
  else {
    const refs = { ...lists, foodIds, foodList, mealList };
    checkPlannerConfig(config, refs, out);
    checkPlannerTuning(config, refs, out);
  }
  return { errors, warnings };
}

export const loadData = (root = ROOT) => loadAssembled(async (f) => JSON.parse(await readFile(join(root, 'data', f), 'utf8'))); // data/manifest.json et ses volumes

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const data = await loadData();
    const { errors, warnings } = validateData(data);
    errors.push(...await validateManifestAt(join(ROOT, 'data')));
    for (const w of warnings) console.warn(`⚠ ${w}`);
    for (const e of errors) console.error(`✗ ${e}`);
    console.log(`${data.foods.foods.length} aliments, ${data.meals.meals.length} repas, 7 jours de semaine type : ${errors.length} erreur(s), ${warnings.length} avertissement(s).`);
    process.exit(errors.length ? 1 : 0);
  } catch (e) {
    console.error(`✗ Impossible de lire les données : ${e.message}`);
    process.exit(1);
  }
}
