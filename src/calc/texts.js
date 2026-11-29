// src/calc/texts.js — textes à copier : un repas, une journée.
// Entrées : un repas résolu, les lignes et totaux d'une journée, la cible.
// Sorties : mealToText, dayToText.

import { isConvertible } from './cooking-states.js';
import { fmtG, fmtKcal, fmtNum, fmtQty, unitOf } from './format.js';

// ---------------------------------------------------------------- textes à copier
const stateSuffix = (f) => (f && isConvertible(f) ? ` (${f.state})` : '');

export function mealToText(m) {
  const t = m.totals;
  const out = [`${m.name} (${m.category}) : ${fmtKcal(t.kcal)} kcal · P ${fmtG(t.protein)} g · G ${fmtG(t.carbs)} g · L ${fmtG(t.fat)} g · F ${fmtG(t.fiber)} g`];
  for (const l of m.lines) out.push(`- ${fmtQty(l.qty)} ${unitOf(l.food)} ${l.food ? l.food.name : l.id}${stateSuffix(l.food)}${l.food?.estimated ? '*' : ''}`);
  if (m.prep) out.push(`Préparation : ${m.prep}`);
  if (m.variant) out.push(`Variante : ${m.variant}`);
  if (m.lines.some((l) => l.food?.estimated) || m.cheat) out.push('* valeur estimée');
  return out.join('\n');
}

export function dayToText(label, rows, totals, target) {
  const out = [`Ma journée (${label})`];
  for (const r of rows) out.push(`- ${r.meal.name} ×${fmtNum(r.factor, r.factor % 1 ? 2 : 0)} : ${fmtKcal(r.meal.totals.kcal * r.factor)} kcal`);
  out.push(`Total : ${fmtKcal(totals.kcal)} kcal · P ${fmtG(totals.protein)} g · G ${fmtG(totals.carbs)} g · L ${fmtG(totals.fat)} g · F ${fmtG(totals.fiber)} g`);
  if (target) out.push(`Cible : ${fmtKcal(target.kcal)} kcal · P ${fmtG(target.protein.min)}–${fmtG(target.protein.max)} g`);
  return out.join('\n');
}
