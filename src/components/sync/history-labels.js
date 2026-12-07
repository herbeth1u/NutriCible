// src/components/sync/history-labels.js — textes de l'écran « Historique » : ligne d'une version, libellé d'accessibilité, états, aperçu par catégorie ; fonctions pures, sans DOM ni store.
// Entrées : une entrée d'historique { id, at, message }, l'identifiant de cet appareil, le résultat de `parseCommitMessage` et celui de `previewVersion`.
// Sorties : BULLETS_MAX, FOLD_AFTER, HELP, UNAVAILABLE, EMPTY, LOADING, IDENTICAL, SAVED_NOTE, versionLine, versionAriaLabel, differenceText, restoreLabel, checkedByDefault, folded, mergeEntries, listAnnouncement, moreAnnouncement.

import { parseCommitMessage } from '../../sync/history.js';
import { dateTimeText } from './labels.js';

/** Puces d'une version montrées dans la liste (les autres : « + N autres »). */
export const BULLETS_MAX = 3;
/** Lignes d'une catégorie visibles avant le repli. */
export const FOLD_AFTER = 5;

export const HELP = "Chaque ligne est l'état de tes données juste après cette modification. Pour retrouver l'état d'avant une action, ouvre la ligne qui la précède.";
export const LOADING = 'Chargement…';
export const EMPTY = "Aucune version pour l'instant : l'historique commence au prochain envoi.";
export const IDENTICAL = 'identique à maintenant';
export const SAVED_NOTE = "L'état actuel reste dans l'historique : tu pourras y revenir.";
/** Textes des états où la liste n'existe pas, par raison de `historyAvailable`. */
export const UNAVAILABLE = Object.freeze({
  off: "L'historique vient du dépôt privé de synchronisation. Configure la synchronisation pour le retrouver.",
  otherTab: "Un autre onglet synchronise : ouvre l'historique dans cet onglet.",
  unsupported: "Ce mode de synchronisation n'a pas d'historique.",
});

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const two = (n) => String(n).padStart(2, '0');

/**
 * Ce qu'affiche une ligne de la liste : `{ id, when, subject, origin, bullets, more, legacy }`. `origin` : « cet appareil » ou « autre appareil »
 * (comparaison de l'appareil du message à `deviceId`), '' pour une entrée ancienne ou sans appareil. `more` = nombre de puces non montrées (0 si aucune).
 */
export function versionLine(entry, { deviceId = '' } = {}) {
  const msg = parseCommitMessage(entry?.message);
  let origin = '';
  if (!msg.legacy && msg.device) origin = msg.device === deviceId ? 'cet appareil' : 'autre appareil';
  return { id: entry?.id ?? '', when: dateTimeText(entry?.at), subject: msg.subject, origin, bullets: msg.lines.slice(0, BULLETS_MAX), more: Math.max(0, msg.lines.length - BULLETS_MAX), legacy: msg.legacy };
}

/** « Voir et restaurer la version du lundi 7 décembre à 20:12 » (heure locale) ; sans date connue, « Voir et restaurer cette version ». */
export function versionAriaLabel(entry) {
  if (!Number.isFinite(entry?.at)) return 'Voir et restaurer cette version';
  const d = new Date(entry.at);
  return `Voir et restaurer la version du ${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} à ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** « 1 différence », « 3 différences ». */
export const differenceText = (count) => `${count} différence${count > 1 ? 's' : ''}`;

/** Texte du bouton de restauration : « Restaurer la sélection (2) ». */
export const restoreLabel = (selected) => `Restaurer la sélection (${selected})`;

/** Catégories cochées d'office : celle de `focus` si elle diffère, sinon aucune. */
export function checkedByDefault(categories, focus) {
  return focus && categories.some((c) => c.id === focus && c.differs) ? [focus] : [];
}

/** Lignes d'une catégorie : `{ shown, hidden }` ; au plus `FOLD_AFTER` visibles tant que le repli est fermé, le reste derrière « Voir tout ». */
export function folded(lines, open = false) {
  if (open || lines.length <= FOLD_AFTER) return { shown: lines, hidden: 0 };
  return { shown: lines.slice(0, FOLD_AFTER), hidden: lines.length - FOLD_AFTER };
}

/** Ajoute une page aux entrées déjà affichées, dans l'ordre reçu, sans doublon (un nouvel envoi décale les pages). */
export function mergeEntries(shown, page) {
  const seen = new Set(shown.map((e) => e.id));
  return [...shown, ...page.filter((e) => !seen.has(e.id))];
}

/** Annonce du lecteur d'écran quand la liste est chargée. */
export function listAnnouncement(count, hasMore) {
  if (count === 0) return EMPTY;
  return `Historique chargé : ${count} version${count > 1 ? 's' : ''}${hasMore ? ', il y en a d\'autres' : ''}.`;
}

/** Annonce du lecteur d'écran quand « Voir plus » a ajouté `added` versions. */
export const moreAnnouncement = (added) => (added > 0 ? `${added} version${added > 1 ? 's' : ''} de plus affichée${added > 1 ? 's' : ''}.` : 'Aucune version de plus.');
