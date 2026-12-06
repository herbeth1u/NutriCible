// src/sync/hlc.js — horloge hybride (HLC) : horodatages comparables comme des chaînes, strictement croissants et postérieurs à tout horodatage lu.
// Entrées : un identifiant d'appareil, une source de temps `now` (ms) et l'état `{ wall, cnt }` à reprendre.
// Sorties : createClock, parseT, formatT, newDeviceId.

const MAX_CNT = 0xffff;
const DEVICE_ID = /^[0-9a-z]{8}$/;
const T_FORMAT = /^(\d{13})\.([0-9a-f]{4})\.([0-9a-z]{8})$/;
const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

/** Horodatage `"<ms sur 13 chiffres>.<compteur hex sur 4>.<deviceId>"` : l'ordre des chaînes est l'ordre voulu. */
export const formatT = (wall, cnt, deviceId) => `${String(wall).padStart(13, '0')}.${cnt.toString(16).padStart(4, '0')}.${deviceId}`;

/** `{ wall, cnt, deviceId }` d'un horodatage, ou null s'il n'a pas le format exact. */
export function parseT(t) {
  const m = typeof t === 'string' ? T_FORMAT.exec(t) : null;
  return m ? { wall: Number(m[1]), cnt: parseInt(m[2], 16), deviceId: m[3] } : null;
}

/** Identifiant d'appareil : 8 caractères `[0-9a-z]` tirés avec `random` (flottant dans [0, 1[). */
export const newDeviceId = (random = Math.random) => Array.from({ length: 8 }, () => ALPHABET[Math.floor(random() * ALPHABET.length)]).join('');

/**
 * Horloge d'un appareil. `tick()` : horodatage d'une modification locale, strictement croissant même si `now` stagne ou recule.
 * `recv(t)` : à appeler pour chaque horodatage distant lu ; toute modification faite ensuite porte un horodatage supérieur à `t`.
 * `snapshot()` : `{ wall, cnt }` à persister et à repasser dans `state` au démarrage suivant.
 * Un compteur qui dépasse 0xffff reporte une milliseconde sur `wall` (le format reste à 4 chiffres hexadécimaux).
 */
export function createClock({ deviceId, now = Date.now, state = { wall: 0, cnt: 0 } }) {
  if (typeof deviceId !== 'string' || !DEVICE_ID.test(deviceId)) throw new TypeError('createClock : deviceId = 8 caractères [0-9a-z]');
  let wall = Number.isFinite(state?.wall) ? state.wall : 0;
  let cnt = Number.isFinite(state?.cnt) ? state.cnt : 0;
  const carry = () => { if (cnt > MAX_CNT) { wall += 1; cnt = 0; } };
  return {
    tick() {
      const t = now();
      if (t > wall) { wall = t; cnt = 0; } else cnt += 1; // l'horloge du système a reculé ou stagné
      carry();
      return formatT(wall, cnt, deviceId);
    },
    recv(t) {
      const r = parseT(t);
      if (!r) return;
      const m = Math.max(wall, r.wall, now());
      if (m === wall && m === r.wall) cnt = Math.max(cnt, r.cnt) + 1;
      else if (m === wall) cnt += 1;
      else if (m === r.wall) cnt = r.cnt + 1;
      else cnt = 0;
      wall = m;
      carry();
    },
    snapshot: () => ({ wall, cnt }),
  };
}
