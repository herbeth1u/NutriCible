// src/components/planner/confirm-labels.js — textes de la boîte « Confirmer avant d'écraser » : titre, corps, boutons, ligne sur l'historique ; fonctions pures, sans DOM ni store.
// Entrées : l'action ('generate', 'reset' ou 'day'), le libellé du jour (« Lundi »), le dépôt de synchronisation (`state.sync.repo`).
// Sorties : confirmTexts, syncNote.

const HINT = 'Ta liste de courses sera recalculée.';
const KEEP_WEEK = 'Garder la semaine actuelle';

/** Titre, corps, bouton sûr (focus initial) et bouton qui écrase d'une action ; `dayLabel` sert à « day » (« Lundi » donne « lundi » dans les phrases). */
export function confirmTexts(action, dayLabel = 'jour') {
  const day = dayLabel.toLowerCase();
  if (action === 'reset') {
    return { title: 'Revenir à la semaine type ?', body: `La semaine actuelle sera remplacée par une nouvelle semaine tirée d'après ta semaine type ; tous les ajustements repartent à ×1. ${HINT}`, safe: KEEP_WEEK, danger: 'Revenir à la semaine type' };
  }
  if (action === 'day') {
    return { title: `Régénérer le ${day} ?`, body: `Les repas du ${day} seront tirés de nouveau ; les autres jours ne changent pas. ${HINT}`, safe: 'Garder ce jour', danger: `Régénérer le ${day}` };
  }
  return { title: 'Remplacer la semaine ?', body: `La semaine actuelle sera remplacée par une nouvelle semaine tirée au sort. ${HINT}`, safe: KEEP_WEEK, danger: 'Remplacer la semaine' };
}

/** Ligne sous le corps : si la synchronisation est réglée (`repo` non vide), l'ancienne semaine reste dans l'historique et la ligne dit où la retrouver (« Historique ») ; sinon seul « Annuler » la rétablit. */
export const syncNote = (repo) => (repo
  ? 'L\'ancienne semaine reste dans l\'historique de synchronisation : ouvre « Historique » pour la retrouver.'
  : 'Sans synchronisation, seul « Annuler » peut la rétablir, et seulement jusqu\'au rechargement de la page.');
