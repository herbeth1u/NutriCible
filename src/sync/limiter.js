// src/sync/limiter.js — plafond de requêtes (fenêtre glissante de 60 s, écart minimal entre écritures) et recul exponentiel des reprises (§ 5.2, § 5.4).
// Entrées : `now()` (ms, injecté), `maxPerMin`, `minWriteGapMs` ; pour le recul, le rang de l'erreur consécutive et un tirage `random` dans [0, 1[.
// Sorties : createLimiter (reserve, backoffMs), backoffMs.

import { BACKOFF_BASE_MS, BACKOFF_MAX_MS, MAX_REQ_PER_MIN, MIN_WRITE_GAP_MS } from './config.js';

const WINDOW_MS = 60_000;
const JITTER = 0.2;

/**
 * Recul après la `n`-ième erreur consécutive (n ≥ 1) : min(BACKOFF_BASE_MS × 2^(n−1), BACKOFF_MAX_MS) × (1 + gigue uniforme dans [−0,2 ; +0,2]),
 * arrondi à la milliseconde. Avec `random() = 0,5` la gigue est nulle : 2 000, 4 000 … 256 000, puis 300 000.
 */
export function backoffMs(n, random = Math.random) {
  const step = Math.min(BACKOFF_BASE_MS * 2 ** (Math.max(1, n) - 1), BACKOFF_MAX_MS);
  return Math.round(step * (1 + (2 * random() - 1) * JITTER));
}

/**
 * Plafond de requêtes. `reserve(kind)` (`'read'` ou `'write'`) réserve le prochain créneau et renvoie le délai (ms, ≥ 0) à attendre avant d'émettre
 * la requête : l'appelant attend ce délai puis émet aussitôt. Les créneaux sont réservés dans l'ordre ; deux requêtes qui encadrent `maxPerMin − 1`
 * autres sont espacées de plus de 60 s (donc jamais plus de `maxPerMin` requêtes sur 60 s glissantes, bornes comprises) ; deux écritures sont
 * espacées d'au moins `minWriteGapMs`. Un créneau réservé et non utilisé reste décompté (prudence).
 */
export function createLimiter({ now, maxPerMin = MAX_REQ_PER_MIN, minWriteGapMs = MIN_WRITE_GAP_MS }) {
  if (typeof now !== 'function') throw new TypeError('createLimiter : « now » (fonction) est requis');
  if (!Number.isInteger(maxPerMin) || maxPerMin < 1) throw new TypeError('createLimiter : « maxPerMin » = entier ≥ 1');
  const slots = []; // instants réservés, croissants ; seuls les `maxPerMin` derniers comptent
  let lastWrite = -Infinity;
  return {
    reserve(kind) {
      if (kind !== 'read' && kind !== 'write') throw new TypeError('reserve : « read » ou « write » attendu');
      const t0 = now();
      let at = Math.max(t0, slots.length ? slots[slots.length - 1] : t0);
      if (slots.length >= maxPerMin) at = Math.max(at, slots[slots.length - maxPerMin] + WINDOW_MS + 1);
      if (kind === 'write') at = Math.max(at, lastWrite + minWriteGapMs);
      slots.push(at);
      if (slots.length > maxPerMin) slots.shift();
      if (kind === 'write') lastWrite = at;
      return at - t0;
    },
    backoffMs,
  };
}
