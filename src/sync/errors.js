// src/sync/errors.js — erreur typée de la synchronisation : un `kind` parmi une liste fermée (§ 3.8) et, si le fournisseur le connaît, un délai de reprise.
// Entrées : un `kind`, un message sans donnée sensible (jamais le jeton) et, en option, `retryAfterMs` (ms).
// Sorties : SyncError, SYNC_ERROR_KINDS.

/** Les causes d'échec que le moteur sait traiter : reprise et message affichés selon le § 5.4. */
export const SYNC_ERROR_KINDS = Object.freeze(['auth', 'notfound', 'public', 'conflict', 'ratelimit', 'network', 'server', 'format']);

export class SyncError extends Error {
  /** `retryAfterMs` : attente avant de réessayer (ms), seulement s'il est connu et fini ; sinon la propriété reste `undefined`. */
  constructor(kind, message, { retryAfterMs } = {}) {
    if (!SYNC_ERROR_KINDS.includes(kind)) throw new TypeError(`SyncError : « kind » inconnu (${SYNC_ERROR_KINDS.join(', ')} attendus)`);
    super(message || kind);
    this.name = 'SyncError';
    this.kind = kind;
    this.retryAfterMs = Number.isFinite(retryAfterMs) ? Math.max(0, Math.round(retryAfterMs)) : undefined;
  }
}
