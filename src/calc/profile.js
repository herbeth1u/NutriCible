// src/calc/profile.js — profil vide, dépense énergétique et cibles d'un jour { active, cheat } (Mifflin-St Jeor).
// Entrées : le profil saisi dans l'interface (jamais de valeur personnelle par défaut), config.calc, config.cheat.
// Sorties : emptyProfile, profileStatus, bmr, restKcal, fatPerKg, dayTarget.

// ---------------------------------------------------------------- profil et cibles
// Aucune valeur personnelle dans le projet : le profil est saisi dans l'interface et vide par défaut.
export const emptyProfile = () => ({ sex: '', age: null, heightCm: null, weightKg: null, weightMinKg: null, weightMaxKg: null, restingKcal: null, activeShortcuts: [null, null, null, null] });

const pos = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;

export function profileStatus(p) {
  const missing = [];
  if (!pos(p.weightKg)) missing.push('poids');
  if (!pos(p.restingKcal)) {
    if (p.sex !== 'M' && p.sex !== 'F') missing.push('sexe');
    if (!pos(p.age)) missing.push('âge');
    if (!pos(p.heightCm)) missing.push('taille');
  }
  return { complete: missing.length === 0, missing };
}

/** Métabolisme de base, formule de Mifflin-St Jeor. */
export function bmr(p, calc) {
  const m = calc.mifflin;
  return m.perKg * p.weightKg + m.perCm * p.heightCm + m.perYear * p.age + (p.sex === 'M' ? m.male : m.female);
}

/** Dépense hors entraînement : valeur « au repos » Garmin si saisie (aucun facteur ajouté), sinon BMR × 1,2. */
export function restKcal(p, calc) {
  return pos(p.restingKcal) ? p.restingKcal : bmr(p, calc) * calc.activityFactor;
}

/** Lipides en g/kg : calc.fatPerKg.rest à 0 kcal actives, décroissant linéairement jusqu'à calc.fatPerKg.active à fullAt, puis constant. */
export function fatPerKg(active, calc) {
  const { rest, active: full, fullAt } = calc.fatPerKg;
  const a = typeof active === 'number' && Number.isFinite(active) && active > 0 ? active : 0;
  return a >= fullAt ? full : rest + ((full - rest) * a) / fullAt;
}

/**
 * Cible d'un jour { active, cheat, cheatKcal? } (null tant que le profil est incomplet).
 * `kcal` : énergie visée si on la donne (budget du jour dans une semaine), sinon la demande du jour sans équilibrage.
 * Protéines : fourchette en g/kg ; lipides : fatPerKg(active) × poids ; glucides : complément calorique ; fibres : par 1 000 kcal visées.
 */
export function dayTarget(day, p, config, kcal = null) {
  if (!profileStatus(p).complete) return null;
  const c = config.calc;
  const rest = restKcal(p, c);
  const active = typeof day.active === 'number' && Number.isFinite(day.active) && day.active > 0 ? day.active : 0;
  const expenditure = rest + active;
  const cheatKcal = typeof day.cheatKcal === 'number' && Number.isFinite(day.cheatKcal) && day.cheatKcal >= 0 ? day.cheatKcal : config.cheat.kcal;
  const demand = day.cheat === true ? Math.max(cheatKcal, expenditure) : expenditure;
  const target = kcal ?? demand;
  const protein = { min: c.protein.minPerKg * p.weightKg, max: c.protein.maxPerKg * p.weightKg };
  protein.mid = (protein.min + protein.max) / 2;
  const fat = fatPerKg(active, c) * p.weightKg;
  const carbs = Math.max(0, (target - protein.mid * 4 - fat * 9) / 4);
  return { rest, active, expenditure, demand, kcal: target, protein, fat, carbs, carbsPerKg: carbs / p.weightKg, fiber: (c.fiberPer1000kcal * target) / 1000 };
}
