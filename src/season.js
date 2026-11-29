// Saisonnalité : fenêtre de mois d'un aliment (`months`) et ce qui s'en déduit.
// Module pur : aucune dépendance, aucune lecture de l'horloge (une date n'est lue que si l'appelant la passe : monthOfDate).
//
// `months` : tableau d'entiers de 1 (janvier) à 12 (décembre), trié croissant, sans doublon, de longueur 1 à 11, formant une plage
// cyclique contiguë (décembre est voisin de janvier). Absent = disponible toute l'année ; on ne stocke jamais les 12 mois.

export const MONTH_LABELS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export const MONTH_NAMES = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const prev = (m) => (m === 1 ? 12 : m - 1);
const next = (m) => (m % 12) + 1;

/** true si `a` est un tableau valide (voir plus haut), quel que soit `a`. */
export function isValidMonths(a) {
  if (!Array.isArray(a)) return false;
  const n = a.length;
  if (n < 1 || n > 11) return false;
  for (let i = 0; i < n; i += 1) {
    if (!Number.isInteger(a[i]) || a[i] < 1 || a[i] > 12) return false;
    if (i > 0 && a[i] <= a[i - 1]) return false;
  }
  let gaps = 0;
  for (let i = 0; i < n; i += 1) if (a[(i + 1) % n] !== next(a[i])) gaps += 1;
  return gaps <= 1;
}

/** true si `months` est absent/invalide (toute l'année) ou contient `m`. */
export function inSeason(months, m) {
  return !isValidMonths(months) || months.includes(m);
}

/** Mois de `from` à `to` inclus, en tournant autour de décembre ; null si l'un est vide/invalide ou si le résultat couvre 12 mois. */
export function rangeToMonths(from, to) {
  const ok = (v) => Number.isInteger(v) && v >= 1 && v <= 12;
  if (!ok(from) || !ok(to)) return null;
  const out = [];
  for (let m = from; ; m = next(m)) {
    out.push(m);
    if (m === to) break;
  }
  return out.length >= 12 ? null : out.sort((a, b) => a - b);
}

/** { from, to } pour un `months` valide ; { from: null, to: null } sinon. Inverse de rangeToMonths. */
export function monthsToRange(months) {
  if (!isValidMonths(months)) return { from: null, to: null };
  const has = new Set(months);
  return { from: months.find((m) => !has.has(prev(m))), to: months.find((m) => !has.has(next(m))) };
}

/** « mars–sept. » (tiret demi-cadratin, sans espace) ; « août » pour un seul mois ; « Toute l'année » si invalide/absent. */
export function monthsLabel(months) {
  if (!isValidMonths(months)) return "Toute l'année";
  const { from, to } = monthsToRange(months);
  return from === to ? MONTH_LABELS[from - 1] : `${MONTH_LABELS[from - 1]}–${MONTH_LABELS[to - 1]}`;
}

/** Intersection des fenêtres valides (tableaux triés, éventuellement vide) ; null si `windows` ne contient aucune fenêtre valide. */
export function intersectMonths(windows) {
  const valid = (windows ?? []).filter(isValidMonths);
  return valid.length ? ALL.filter((m) => valid.every((w) => w.includes(m))) : null;
}

/** true si `n` est un entier de 1 à 12. */
export const isMonth = (n) => Number.isInteger(n) && n >= 1 && n <= 12;

/** Mois (1–12) d'une date, en heure locale. C'est le SEUL endroit qui lit un objet Date ; l'horloge n'est lue que dans store.js. */
export const monthOfDate = (date) => date.getMonth() + 1;

/** Mois de référence : le forçage de l'utilisateur (`override`, entier 1–12) s'il existe, sinon le mois de l'horloge (`clockMonth`), sinon null. Fonction pure : l'horloge est lue par store.js, jamais ici. */
export const effectiveMonth = (override, clockMonth) => (isMonth(override) ? override : isMonth(clockMonth) ? clockMonth : null);

/** Un repas est de saison au mois `month` si `month` est absent/invalide, si le repas n'a aucune fenêtre (`seasonMonths` null/absent) ou si `seasonMonths` contient `month`. `seasonMonths: []` → jamais de saison. */
export const mealInSeason = (meal, month) => !isMonth(month) || !Array.isArray(meal?.seasonMonths) || meal.seasonMonths.includes(month);

/** Libellé d'un ensemble de mois quelconque (pas forcément contigu), trié, sans doublon : « févr., oct.–nov. » ; « Aucun mois » pour un tableau vide ; « Toute l'année » pour null/absent. Une suite consécutive de 2 mois ou plus s'écrit début–fin ; décembre–janvier forme une suite (« déc.–janv. ») ; les 12 mois donnent « Toute l'année ». */
export function monthsRunsLabel(months) {
  if (!Array.isArray(months)) return "Toute l'année";
  const set = new Set(months.filter(isMonth));
  if (set.size === 12) return "Toute l'année";
  if (!set.size) return 'Aucun mois';
  const runs = [];
  for (let m = 1; m <= 12; m += 1) {
    if (!set.has(m) || set.has(prev(m))) continue; // une suite commence à un mois dont le précédent (cyclique) est absent
    let to = m;
    while (set.has(next(to))) to = next(to);
    runs.push(to === m ? MONTH_LABELS[m - 1] : `${MONTH_LABELS[m - 1]}–${MONTH_LABELS[to - 1]}`);
  }
  return runs.join(', ');
}
