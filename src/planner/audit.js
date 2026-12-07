// src/planner/audit.js — avertissements d'un planning lu : règles non tenues, repas introuvables, budget hors de portée.
// Entrées : `ctx` établi avec withPlanMonth, les jours lus par viewPlan et le bilan de la semaine.
// Sorties : auditPlan, legumeCount (internes au dossier).

import { fmtKcal, fmtNum } from '../calc.js';
import { FACTOR_MAX, FACTOR_MIN } from '../day.js';
import { MONTH_NAMES, mealInSeason, monthsRunsLabel } from '../season.js';
import { batchPartsOf, isBatch, isLegume, isOffal, isSalmon, mealIndex, monthOf, optionalSlots, slotsFor } from './rules.js';
import { mandatorySlotCount, repeatsAllowed } from './variety.js';

/** Nombre de repas à légumineuses de la semaine (jours lus par `viewPlan`). */
export const legumeCount = (ctx, days) => days.reduce((n, d) => n + d.items.filter((it) => it.meal && isLegume(it.meal, ctx.config)).length, 0);

const pct = (ratio) => fmtNum(Math.floor(ratio * 100 + 1e-9)); // arrondi vers le bas : un manque ne s'affiche jamais à son seuil
/** Texte du manque d'une macro sur la semaine (`m` : entrée de `weekMacros`). */
const macroWeekText = (k, m) => ({
  protein: `protéines à ${pct(m.ratio)} % du minimum cette semaine`,
  carbs: `glucides à ${pct(m.ratio)} % de la cible cette semaine`,
  fiber: `fibres à ${pct(m.ratio)} % de la cible cette semaine`,
  fat: `lipides à ${pct(m.ratio)} % des kcal cette semaine (minimum ${pct(m.min)} %)`,
})[k];

/** Avertissements : règles non tenues, repas introuvables, budget hors de portée. Dérivés du planning, jamais stockés. */
export function auditPlan(ctx, days, week = null) {
  const { config } = ctx;
  const p = config.planner;
  const month = monthOf(ctx); // mois du planning : l'appelant (viewPlan) passe un contexte établi avec withPlanMonth
  const out = [];
  // `level` : 'warn' (règle non tenue) ou 'info' (à savoir, sans gravité : un repas qui revient réutilise des ingrédients déjà achetés).
  const warn = (day, code, text, level = 'warn') => out.push({ day, code, text, level });
  const seen = new Map(); // id → jours où le repas apparaît (hors parts d'un plat en plusieurs fois)
  const parts = new Map(); // id d'un plat en plusieurs fois → { meal, n } : le repas et son nombre de parts présentes
  let salmon = 0;
  let offal = 0;
  for (const d of days) {
    const where = d.label;
    const have = new Set([...d.items, ...d.removedItems].map((it) => it.slot)); // un créneau retiré volontairement n'est pas « vide »
    const optional = optionalSlots(ctx, d); // un créneau optionnel absent n'est pas un créneau vide
    for (const slot of slotsFor(ctx, d)) if (!have.has(slot) && !optional.includes(slot)) warn(where, 'empty-slot', `Aucun repas disponible pour le créneau « ${slot} ».`);
    for (const it of d.items) {
      if (!it.meal) { warn(where, 'missing-meal', `Un repas du planning n'existe plus (« ${it.id} ») : regénère ce jour.`); continue; }
      if (it.meal.incomplete) warn(where, 'incomplete', `« ${it.meal.name} » est incomplet (aliment supprimé) : regénère ce jour.`);
      if (isBatch(it.meal)) parts.set(it.id, { meal: it.meal, n: (parts.get(it.id)?.n ?? 0) + 1 });
      else seen.set(it.id, [...(seen.get(it.id) ?? []), d.label]);
      if (isSalmon(it.meal, config)) salmon += 1;
      if (isOffal(it.meal, config)) offal += 1;
      if (it.meal.category !== it.slot) warn(where, 'category', `« ${it.meal.name} » est un repas « ${it.meal.category} » placé sur le créneau « ${it.slot} ».`);
      if (!mealInSeason(it.meal, month)) warn(where, 'season', `« ${it.meal.name} » n'est pas de saison en ${MONTH_NAMES[month - 1]} (de saison : ${monthsRunsLabel(it.meal.seasonMonths)}).`);
    }
    // L'écart se compare à la cible de maintien ; pas d'avertissement quand l'écart est voulu (repas retiré, curseur ≠ ×1),
    // sauf si le facteur est bloqué à une borne de portion : l'écart est alors subi.
    const voluntary = d.removedItems.length > 0 || (d.mult !== 1 && d.factor > FACTOR_MIN && d.factor < FACTOR_MAX);
    if (d.budget !== null && !voluntary && Math.abs(d.delta) > p.gapWarning * d.budget) {
      warn(where, 'kcal-gap', `Budget de ${fmtKcal(d.budget)} kcal hors de portée avec ces repas (portions limitées à ×${fmtNum(d.factor, 2)}) : écart de ${fmtKcal(d.delta)} kcal.`);
    }
    // Bonus de la veille d'une grosse sortie : information (il déplace des kcal entre deux jours, le total de la semaine ne change pas).
    if (d.bonus > 0) warn(where, 'bonus', `+${fmtKcal(d.bonus)} kcal de bonus : le jour précède une grosse sortie (repris le jour de la sortie).`, 'info');
    if (d.take > 0) warn(where, 'bonus-take', `−${fmtKcal(d.take)} kcal repris sur ce jour pour le bonus du jour précédent.`, 'info');
  }
  // Variété : une répétition est normale (achats et cuisson par lots) tant qu'elle reste sous le plafond et le budget de la semaine.
  for (const [id, labels] of seen) {
    if (labels.length > p.variety.maxPerMeal) warn(null, 'repeat-cap', `« ${mealIndex(ctx).get(id)?.name ?? id} » revient ${labels.length} fois dans la semaine (${labels.join(', ')}) : plus que les ${p.variety.maxPerMeal} fois prévues.`, 'info');
  }
  // Un plat en plusieurs fois présent à un autre nombre de parts que `batchParts` : avertissement (aucun à 0 part ni au nombre voulu).
  for (const { meal, n } of parts.values()) {
    if (n !== batchPartsOf(meal)) warn(null, 'batch', `« ${meal.name} » : ${n} ${n > 1 ? 'parts' : 'part'} sur ${batchPartsOf(meal)}.`);
  }
  const regular = days.flatMap((d) => d.items.filter((it) => it.meal && !(d.cheat && it.meal.cheat) && !isBatch(it.meal)).map((it) => it.id)); // ni les blocs cheat meal ni les parts ne comptent dans la variété
  const distinct = new Set(regular).size;
  // Budget de la semaine lue : au moins celui des créneaux obligatoires (un repas retiré ne déclenche rien), et celui de tous les
  // créneaux occupés (repas présents et retirés) : un planning dont les créneaux optionnels sont présents a plus de repas, donc plus de répétitions permises.
  const occupied = days.reduce((n, d) => n + [...d.items, ...d.removedItems].filter((it) => !(d.cheat && it.meal?.cheat) && !isBatch(it.meal)).length, 0);
  const allowed = repeatsAllowed(config, Math.max(mandatorySlotCount(ctx, days), occupied));
  if (regular.length && regular.length - distinct > allowed) {
    warn(null, 'variety', `Seulement ${fmtNum(Math.floor((distinct / regular.length) * 100))} % de repas distincts cette semaine (minimum ${fmtNum(Math.round(p.variety.minDistinctShare * 100))} %) : trop de repas reviennent.`);
  }
  // Surplus du cheat meal que les coupes des autres jours ne remboursent pas : jamais caché.
  if (week && week.unrepaid > 0) {
    warn(null, 'unrepaid', `Surplus de ${fmtKcal(week.unrepaid)} kcal non remboursé cette semaine : les autres jours ne peuvent pas être réduits davantage (plafond de ${fmtNum(config.balance.cutCap * 100)} % de la dépense de repos par jour).`);
  }
  // Bilan des macros de la semaine : un manque restant après la seconde passe est toujours affiché.
  for (const k of week?.macros?.short ?? []) warn(null, 'macro-week', macroWeekText(k, week.macros[k]));
  const legumes = legumeCount(ctx, days);
  if (legumes < p.rules.minLegumeMeals) {
    warn(null, 'legume', legumes ? `Seulement ${legumes} repas avec légumineuses cette semaine (minimum ${p.rules.minLegumeMeals}).` : `Aucun repas avec légumineuses cette semaine (minimum ${p.rules.minLegumeMeals}).`);
  }
  if (salmon > p.rules.maxSalmonMeals) warn(null, 'salmon', `Saumon : ${salmon} repas cette semaine (maximum ${p.rules.maxSalmonMeals}).`);
  if (offal > p.rules.maxOffalPerWeek) warn(null, 'offal', `${offal} repas d'abats cette semaine (maximum ${p.rules.maxOffalPerWeek}).`);
  return out;
}
