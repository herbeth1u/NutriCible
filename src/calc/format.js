// src/calc/format.js — affichage des nombres (arrondi à l'unité, typographie française) et normalisation des textes de recherche.
// Entrées : des nombres, des aliments (unité), des textes ; aucune dépendance.
// Sorties : roundDisplay, fmtNum, fmtInt, fmtSigned, fmtPct, fmtKcal, fmtG, fmtQty, fmtPer100, unitOf, normalize.

// ---------------------------------------------------------------- affichage
// Affichage arrondi à l'unité (kcal et macros), partout. Les calculs internes ne sont jamais arrondis.
/** Valeur affichée d'un nombre de kcal ou de g : arrondi à l'unité, jamais −0. Sert aussi aux comparaisons à un seuil. */
export const roundDisplay = (n) => Math.round(n) || 0;
export const fmtNum = (n, d = 0) => Number(n).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
/** Seul formateur des kcal et des macros : entier, espace insécable des milliers. */
export const fmtInt = (n) => fmtNum(roundDisplay(n));
/** Écart signé : « +12 », « −12 », « 0 » sans signe. */
export const fmtSigned = (n) => { const r = roundDisplay(n); return `${r > 0 ? '+' : ''}${fmtInt(r)}`; };
/** Écart relatif signé d'un rapport : 1,4 → « +40 % » (signe « + » ou « − », espace insécable avant « % »). */
export const fmtPct = (ratio) => `${fmtSigned((ratio - 1) * 100)} %`;
export const fmtKcal = fmtInt;
export const fmtG = fmtInt;
/** Quantité : entière, sauf sous 5 g où l'on garde une décimale. */
export const fmtQty = (n) => (Math.abs(n) < 5 && n !== Math.round(n) ? fmtNum(Math.round(n * 10) / 10, 1) : fmtNum(Math.round(n)));
/** Pour 100 g : une décimale si nécessaire. */
export const fmtPer100 = (n) => fmtNum(Math.round(n * 10) / 10, Number.isInteger(Math.round(n * 10) / 10) ? 0 : 1);
export const unitOf = (food) => (food && food.unit === 'ml' ? 'ml' : 'g');

/** Recherche insensible à la casse, aux accents et aux ligatures (« œufs » = « oeufs »). */
export const normalize = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').trim();
