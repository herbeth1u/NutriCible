// src/sync/messages.js — messages d'erreur de la synchronisation (tableau du § 5.4 et cas limite 34), en français, sans donnée sensible.
// Entrées : un `kind` d'erreur (ou `'blocked'`, `'storage'`, `'upgrade'`) et, pour `ratelimit`, l'heure de reprise (ms).
// Sorties : ERROR_MESSAGES, statusMessage.

/** Texte affiché pour chaque `kind` (le message de `ratelimit` dépend de l'heure de reprise : voir `statusMessage`). */
export const ERROR_MESSAGES = Object.freeze({
  auth: "Jeton refusé ou sans droit d'écriture sur ce dépôt.",
  notfound: "Dépôt introuvable : vérifie « propriétaire/dépôt » et l'accès du jeton à ce dépôt.",
  public: 'Ce dépôt est public : la synchronisation est refusée pour protéger tes données.',
  conflict: 'Conflit répété avec un autre appareil, nouvel essai automatique.',
  network: 'Hors ligne : les modifications seront envoyées au retour du réseau.',
  server: 'GitHub est momentanément indisponible, nouvel essai automatique.',
  format: "Le fichier distant n'est pas un fichier NutriCible. L'appli n'y touche pas.",
  blocked: 'Un autre appareil utilise une version plus récente. Mets cette appli à jour.',
  storage: "Impossible d'enregistrer l'état de synchronisation (stockage plein)",
  upgrade: "Le fichier distant est dans un ancien format : la mise à niveau du dépôt n'est pas encore disponible.",
});

const two = (n) => String(n).padStart(2, '0');

/** Message d'un `kind` (null si inconnu ou absent). `ratelimit` : « reprise à HH:MM » (heure locale de `retryAt`), sans heure si elle est inconnue. */
export function statusMessage(kind, { retryAt = null } = {}) {
  if (kind === 'ratelimit') {
    const when = Number.isFinite(retryAt) ? new Date(retryAt) : null;
    return `Limite de débit GitHub atteinte${when ? `, reprise à ${two(when.getHours())}:${two(when.getMinutes())}` : ''}.`;
  }
  return Object.hasOwn(ERROR_MESSAGES, kind) ? ERROR_MESSAGES[kind] : null;
}
