// tests/data/quiches-helpers.mjs : données, contexte du recueil réel et outils communs des tests des quiches (quiches*.test.mjs).
import { FICTIVE, plannerCtx, uniformDays, world } from '../helpers.mjs';

export const LEGUMES = ['brocoli', 'poireau', 'champignons', 'courgette', 'chou-fleur'];
export const IDS = LEGUMES.flatMap((l) => [`din-quiche-poulet-${l}`, `din-quiche-poulet-${l}-cancoillotte`]);
export const isQuiche = (id) => id?.startsWith('din-quiche-poulet-');
/** kcal par part et densité attendues (recalculées avec la fonction de calcul unique, à ±3 %). */
export const TABLE = {
  'din-quiche-poulet-brocoli': [551, 'Modéré'], 'din-quiche-poulet-brocoli-cancoillotte': [598, 'Modéré'],
  'din-quiche-poulet-poireau': [544, 'Léger'], 'din-quiche-poulet-poireau-cancoillotte': [592, 'Modéré'],
  'din-quiche-poulet-champignons': [537, 'Léger'], 'din-quiche-poulet-champignons-cancoillotte': [585, 'Modéré'],
  'din-quiche-poulet-courgette': [527, 'Léger'], 'din-quiche-poulet-courgette-cancoillotte': [575, 'Modéré'],
  'din-quiche-poulet-chou-fleur': [538, 'Léger'], 'din-quiche-poulet-chou-fleur-cancoillotte': [585, 'Modéré'],
};
/** Quantités d'une part (g ou ml) : un tiers de la recette entière. */
export const PART = { 'filet-poulet': 100, oeufs: 55, 'lait-demi-ecreme': 50, 'fromage-blanc-0': 33.3, 'huile-olive': 6.7, 'i-farine-t150': 66.7 };
export const LEG_QTY = 116.7;
export const qty = (meal, id) => meal.lines.find((l) => l.id === id)?.qty;

/** Le recueil réel avec des paquets à chaque semaine (`weekChance: 1`) ou la configuration d'origine ; `tune: false` désactive la retouche. */
export async function setup({ weekChance = null, tune = true, month = null } = {}) {
  const w = await world();
  const planner = { ...w.config.planner, tune: { ...w.config.planner.tune, enabled: tune } };
  if (weekChance !== null) planner.batch = { ...planner.batch, weekChance, maxPerWeek: 1 };
  const w2 = { ...w, config: { ...w.config, planner } };
  return { w: w2, ctx: { ...plannerCtx(w2, FICTIVE), month } };
}
export const week = (active) => uniformDays({ active, cheat: false });
/** Parts de quiche d'un planning : { identifiant: [{ day, slot }] }. */
export function partsIn(plan) {
  const out = {};
  plan.days.forEach((d, day) => { for (const [slot, id] of d.meals) if (isQuiche(id)) (out[id] ??= []).push({ day, slot }); });
  return out;
}
