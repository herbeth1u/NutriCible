// src/variants/name.js — nom automatique d'une variante : l'aliment remplacé est remplacé dans le nom du repas (règles de 5.1 des specs).
// Entrées : nom du repas, ancien et nouvel aliments (champ `court`), { qualifiers, nameMax } lus dans config.variants par l'appelant.
// Sorties : variantName ({ name, rule, fallback }), uniqueName, et fold, formes, canon, trouver (testés à part). Pur : aucun DOM, aucun store, aucune config en dur.

import { nameTaken } from '../calc.js';
import { variantBase } from '../substitute.js';

const VARIANT_SUFFIX = ' (variante)';
// Articles qui demandent un genre (comparés après `fold`) : « au lait » ne devient pas « au poire » (règle 2).
const BLOCKING_ARTICLE = /(?:^|\s)(?:au|aux|a la|a l'|du|de la|de l'|le|la|l'|les|des|un|une)\s*$/;
const VOWEL_START = /^[aeiouyhàâäéèêëîïôöùûüœ]/;

/** Minuscules, ’ → ', œ → o, æ → a, sans diacritiques : un caractère de sortie par caractère d'entrée (les positions coïncident avec le nom d'origine). */
export function fold(s) {
  return [...String(s).normalize('NFC')].map((ch) => {
    const l = ch.toLowerCase();
    const r = l === '’' ? "'" : l === 'œ' ? 'o' : l === 'æ' ? 'a' : l.normalize('NFD').replace(/[̀-ͯ]/g, '');
    return r.length === ch.length ? r : l.length === ch.length ? l : ch;
  }).join('');
}

/** Formes d'écriture d'un aliment : son champ `court` découpé sur `|`, ou son nom. */
export const formes = (food) => (typeof food.court === 'string' && food.court.trim() ? food.court.split('|').map((x) => x.trim()).filter(Boolean) : [food.name]);
/** Forme canonique : celle qu'on écrit dans un nom de repas. */
export const canon = (food) => formes(food)[0];

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Première occurrence (la plus à gauche, à position égale la plus longue) d'une forme de `food` dans `nom` : { index, len } ou null.
 * Limites de mot : le tiret fait partie d'un mot (« mangue » ne se trouve pas dans « mangue-ananas ») ; un s ou un x final est toléré.
 */
export function trouver(nom, food) {
  const hay = fold(nom);
  let best = null;
  for (const form of formes(food)) {
    const f = fold(form).replace(/[sx]$/, '');
    if (!f) continue;
    const m = new RegExp(`(?<![a-z0-9-])${escapeRe(f)}[sx]?(?![a-z0-9-])`).exec(hay);
    if (m && (!best || m.index < best.index || (m.index === best.index && m[0].length > best.len))) best = { index: m.index, len: m[0].length };
  }
  return best;
}

/** Fin de la zone remplacée : la fin de l'occurrence, plus au plus 2 qualificatifs de cuisson qui la suivent (« œufs durs », « poêlé »). */
function zoneEnd(foldedBase, end, qualifiers) {
  let e = end;
  for (let i = 0; i < 2; i += 1) {
    const m = /^ ([^\s()]+)/.exec(foldedBase.slice(e));
    if (!m || !qualifiers.has(m[1])) break;
    e += m[0].length;
  }
  return e;
}

/** Nom d'origine + « (variante) », le nom étant tronqué à la dernière limite de mot pour tenir dans `nameMax`. */
function fallbackName(name, nameMax) {
  if (name.length + VARIANT_SUFFIX.length <= nameMax) return name + VARIANT_SUFFIX;
  const room = Math.max(1, nameMax - VARIANT_SUFFIX.length);
  const cut = name.slice(0, room);
  const word = cut.lastIndexOf(' ');
  return (word > 0 && name[room] !== ' ' ? cut.slice(0, word) : cut).trimEnd() + VARIANT_SUFFIX;
}

/**
 * Nom d'une variante de `nom` où `oldFood` est remplacé par `newFood`. Règles, dans l'ordre :
 *  1. l'ancien aliment (et ses qualificatifs) est remplacé par `canon(newFood)` ; « de » devient « d' » devant une voyelle ;
 *  2. si un article qui demande un genre le précède : « base (nouveau à la place de ancien) » ;
 *  3. aliment absent du nom : « base avec nouveau » (« et » si le nom contient déjà « avec »).
 * Le suffixe entre parenthèses final (« (avant une grosse sortie) ») reste en fin de nom ; au-delà de `nameMax`, repli « nom (variante) » (`fallback: true`).
 * @param {string} nom @param {{name:string, court?:string}} oldFood @param {{name:string, court?:string}} newFood
 * @param {{qualifiers:string[], nameMax:number}} opts
 * @returns {{name:string, rule:1|2|3, fallback:boolean}}
 */
export function variantName(nom, oldFood, newFood, { qualifiers, nameMax }) {
  const origin = variantBase(String(nom).normalize('NFC'));
  const [, base, suffix = ''] = /^(.*?)(\s\([^()]*\))?$/s.exec(origin);
  const word = canon(newFood);
  const found = trouver(base, oldFood);
  let name;
  let rule;
  if (!found) {
    rule = 3;
    name = `${base}${base.includes(' avec ') ? ' et ' : ' avec '}${word}${suffix}`;
  } else {
    const before = base.slice(0, found.index);
    if (BLOCKING_ARTICLE.test(fold(before))) {
      rule = 2;
      name = `${base} (${word} à la place de ${base.slice(found.index, found.index + found.len).toLowerCase()})${suffix}`;
    } else {
      rule = 1;
      const end = zoneEnd(fold(base), found.index + found.len, new Set(qualifiers.map(fold)));
      const shown = found.index === 0 ? word[0].toUpperCase() + word.slice(1) : word;
      let head = before;
      if (/(?:^|\s)de $/.test(fold(head)) && VOWEL_START.test(shown.toLowerCase())) head = `${head.slice(0, -3)}${head.slice(-3, -2)}'`;
      else if (/(?:^|\s)d'$/.test(fold(head)) && !VOWEL_START.test(shown.toLowerCase())) head = `${head.slice(0, -1)}e `;
      name = `${head}${shown}${base.slice(end)}${suffix}`;
    }
  }
  return name.length > nameMax ? { name: fallbackName(origin, nameMax), rule, fallback: true } : { name, rule, fallback: false };
}

/** `base` si aucun nom de `names` ne le porte (sans accents ni casse), sinon `base 2`, `base 3`… Pur : le repas qui garde son nom ne figure pas dans `names`. */
export function uniqueName(base, names) {
  let n = base;
  for (let i = 2; nameTaken(n, names); i += 1) n = `${base} ${i}`;
  return n;
}
