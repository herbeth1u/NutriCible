// scripts/validate/balance-config.js : blocs de config.json du budget de la semaine (cheat, balance, activity, calc.fatPerKg).
// Entrées : config et le collecteur d'erreurs.
// Sorties : checkBalanceConfig.
import { isNum, isObj } from './values.js';

/** Un nombre fini à `path` dans `obj` ; rend la valeur, ou `undefined` (erreur signalée) si elle manque ou n'est pas un nombre fini. */
function finite(obj, path, err) {
  const v = path.split('.').reduce((o, k) => (isObj(o) ? o[k] : undefined), obj);
  if (!isNum(v)) { err(`config : ${path} doit être un nombre fini`); return undefined; }
  return v;
}

/** Contrôle les paramètres du calcul du budget de la semaine (src/calc/balance.js) et des raccourcis de calories actives. */
export function checkBalanceConfig(config, { err }) {
  for (const [key, block] of [['cheat', config.cheat], ['balance', config.balance], ['balance.eveBonus', config.balance?.eveBonus], ['activity', config.activity], ['calc.fatPerKg', config.calc?.fatPerKg]]) {
    if (!isObj(block)) err(`config : bloc « ${key} » manquant`);
  }
  const num = (path) => finite(config, path, err);
  const kcal = num('cheat.kcal');
  const completeFrom = num('cheat.completeFrom');
  const cutCap = num('balance.cutCap');
  const rate = num('balance.eveBonus.rate');
  const fromActive = num('balance.eveBonus.fromActive');
  const maxKcal = num('balance.eveBonus.maxKcal');
  const max = num('activity.max');
  num('activity.step');
  num('calc.fatPerKg.rest');
  num('calc.fatPerKg.active');
  const fullAt = num('calc.fatPerKg.fullAt');

  if (kcal !== undefined && kcal <= 0) err('config : cheat.kcal doit être > 0');
  if (completeFrom !== undefined && completeFrom < 0) err('config : cheat.completeFrom doit être ≥ 0');
  if (cutCap !== undefined && (cutCap < 0 || cutCap > 1)) err('config : balance.cutCap doit être compris entre 0 et 1');
  if (rate !== undefined && (rate < 0 || rate > 1)) err('config : balance.eveBonus.rate doit être compris entre 0 et 1');
  if (fromActive !== undefined && fromActive <= 0) err('config : balance.eveBonus.fromActive doit être > 0');
  if (maxKcal !== undefined && maxKcal <= 0) err('config : balance.eveBonus.maxKcal doit être > 0');
  if (fullAt !== undefined && fullAt <= 0) err('config : calc.fatPerKg.fullAt doit être > 0');

  const shortcuts = config.activity?.shortcuts;
  if (!Array.isArray(shortcuts) || shortcuts.length !== 4) err('config : activity.shortcuts doit contenir 4 valeurs');
  else if (max !== undefined && !shortcuts.every((v) => Number.isInteger(v) && v >= 0 && v <= max)) err(`config : activity.shortcuts doit contenir 4 entiers de 0 à ${max}`);
}
