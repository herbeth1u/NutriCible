// src/sync/params.js — le paramètre de synchronisation saisi par l'utilisateur : dépôt « propriétaire/nom » et jeton, nettoyés avant tout usage (cas 37 et 38).
// Entrées : le texte saisi (dépôt, URL ou jeton collés, avec espaces ou retours à la ligne).
// Sorties : REPO_PATTERN, normalizeRepo (texte réduit ou null), cleanToken (texte sans blanc) ; fonctions pures, sans état.

/** Forme valide d'un dépôt (§ 7.2) : propriétaire, barre oblique, nom. */
export const REPO_PATTERN = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;

const URL_PREFIX = /^(?:https?:\/\/)?(?:www\.)?github\.com\//i;

/**
 * Dépôt réduit à `propriétaire/nom`, ou null s'il est invalide. Accepte une URL (`https://github.com/propriétaire/nom`, avec `.git`, barre finale ou
 * chemin en plus) et des blancs autour du texte ; un blanc à l'intérieur le rend invalide (aucune lecture ne devine un autre dépôt).
 */
export function normalizeRepo(input) {
  if (typeof input !== 'string') return null;
  let text = input.trim();
  if (URL_PREFIX.test(text)) text = text.replace(URL_PREFIX, '').split(/[?#]/)[0].split('/').slice(0, 2).join('/');
  text = text.replace(/\.git$/i, '');
  return REPO_PATTERN.test(text) ? text : null;
}

/** Jeton sans aucun blanc (espaces, retours à la ligne et tabulations collés avec lui sont retirés) ; une entrée qui n'est pas du texte donne ''. */
export const cleanToken = (input) => (typeof input === 'string' ? input.replace(/\s+/g, '') : '');
