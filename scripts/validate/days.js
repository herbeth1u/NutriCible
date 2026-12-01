// scripts/validate/days.js : semaine type de data/days.json (7 jours { label, active, cheat }).
// Entrées : days, config.json (activity.max) et le collecteur d'erreurs.
// Sorties : checkDays.
import { isNum } from './values.js';

const WEEK_DAYS = 7;

export function checkDays({ days }, config, { err }) {
  const max = config.activity?.max;
  if (!Array.isArray(days.week) || days.week.length !== WEEK_DAYS) { err(`days.json : la semaine type doit contenir ${WEEK_DAYS} jours`); return; }
  if (days.days !== undefined) err('days.json : « days » (journées types de repas) n\'existe plus : seule la semaine type est conservée');
  days.week.forEach((w, i) => {
    const where = `semaine type, jour ${i + 1}`;
    if (typeof w?.label !== 'string' || !w.label.trim()) err(`${where} : libellé manquant`);
    if (!Number.isInteger(w?.active) || w.active < 0 || (isNum(max) && w.active > max)) err(`${where} : « active » doit être un entier de 0 à ${max} (calories actives)`);
    if (typeof w?.cheat !== 'boolean') err(`${where} : « cheat » doit être un booléen`);
  });
}
