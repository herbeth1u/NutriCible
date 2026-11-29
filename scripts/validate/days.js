// scripts/validate/days.js : journées types (repas connus, facteurs de portion, une journée par type) et semaine type.
// Entrées : days, les types de journée de config.json, les identifiants de repas, le collecteur d'erreurs.
// Sorties : checkDays.
import { isNum } from './values.js';

export function checkDays({ days }, { dayTypes }, mealIds, { err }) {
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
}
