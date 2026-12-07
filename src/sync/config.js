// src/sync/config.js — constantes de la synchronisation (périodes, plafonds, recul, chemin et format du fichier distant).
// Entrées : aucune (valeurs fixes, non configurables par l'utilisateur).
// Sorties : POLL_MS, PUSH_DEBOUNCE_MS, MIN_WRITE_GAP_MS, MAX_REQ_PER_MIN, MAX_CONFLICT_RETRIES, BACKOFF_BASE_MS, BACKOFF_MAX_MS, RATELIMIT_MIN_WAIT_MS, FOCUS_THROTTLE_MS, REPO_CHECK_MS, REQUEST_TIMEOUT_MS, SYNC_PATH, SYNC_FORMAT, HISTORY_PAGE_SIZE, SUBJECT_MAX, MESSAGE_MAX_LINES.

/** Période du sondage, onglet visible. */
export const POLL_MS = 20_000;
/** Délai entre la dernière modification et l'envoi. */
export const PUSH_DEBOUNCE_MS = 1_500;
/** Écart minimal entre deux écritures. */
export const MIN_WRITE_GAP_MS = 1_000;
/** Plafond de requêtes sur 60 s glissantes (sondages et écritures). */
export const MAX_REQ_PER_MIN = 20;
/** Tentatives pull → fusion → push par cycle en cas de conflit. */
export const MAX_CONFLICT_RETRIES = 5;
/** Recul exponentiel (×2, ±20 % de gigue) : premier délai et délai maximal. */
export const BACKOFF_BASE_MS = 2_000;
export const BACKOFF_MAX_MS = 300_000;
/** Attente minimale sur `ratelimit` sans date de reprise. */
export const RATELIMIT_MIN_WAIT_MS = 60_000;
/** Écart minimal entre deux pulls déclenchés par le focus, la visibilité ou le retour du réseau. */
export const FOCUS_THROTTLE_MS = 2_000;
/** Période de la revérification « dépôt privé » (30 minutes). */
export const REPO_CHECK_MS = 1_800_000;
/** Délai maximal d'une requête au fournisseur ; au-delà, l'erreur est `network`. */
export const REQUEST_TIMEOUT_MS = 15_000;
/** Chemin du fichier distant, à la racine du dépôt. */
export const SYNC_PATH = 'nutricible-sync.json';
/** Format du fichier distant (structure des enregistrements) ; `dataFormat` suit `FORMAT` de `src/store/format/migrations.js`. */
export const SYNC_FORMAT = 1;
/** Entrées d'historique demandées par page (une requête) ; l'API en accepte 100 au plus. */
export const HISTORY_PAGE_SIZE = 50;
/** Longueur maximale du sujet d'un message de commit. */
export const SUBJECT_MAX = 72;
/** Nombre maximal de puces d'un message de commit. */
export const MESSAGE_MAX_LINES = 20;
