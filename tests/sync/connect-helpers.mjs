// tests/sync/connect-helpers.mjs — outils des tests de la première connexion (lot 5) : enregistrements d'un côté et de l'autre, tirages de couples (local, distant) à graine fixe (ce fichier n'est pas un test).
import { createClock } from '../../src/sync/hlc.js';
import { stamp, toRecordMap } from '../../src/sync/merge.js';
import { toRecords } from '../../src/sync/records.js';
import { reconcile } from '../../src/sync/first-connection.js';
import { isDefault } from '../../src/store/sync-remote.js';
import { mulberry32 } from './helpers.mjs';

export const LOCAL = 'aaaaaaaa';
export const REMOTE = 'bbbbbbbb';
export const NOW = 1_700_000_000_000;
export const rec = (ms, device, v) => ({ t: `${String(ms).padStart(13, '0')}.0000.${device}`, v });
export const tomb = (ms, device) => ({ t: `${String(ms).padStart(13, '0')}.0000.${device}`, x: 1 });
/** Horloge du côté local, au temps fixe `NOW`. */
export const localClock = () => createClock({ deviceId: LOCAL, now: () => NOW });
/** `reconcile` avec l'horloge locale et la définition de « valeur par défaut » du store. */
export const run = (localRecords, remoteRecords, { clock = localClock(), isDef = isDefault } = {}) => reconcile({ localRecords, remoteRecords, clock, isDefault: isDef });
/** Valeur par défaut des tirages : le mot DEFAULT (le singleton n'a rien de renseigné). */
export const isDefaultWord = (key, value) => value === null || value === 'DEFAULT';

/** Enregistrements d'un état utilisateur, horodatés par `device` à `ms` (comme `stamp` puis `toRecordMap` le font au cycle). */
export function stampedAt(user, ms, device) {
  const proj = toRecords(user);
  const meta = {};
  stamp(meta, proj, createClock({ deviceId: device, now: () => ms }));
  return toRecordMap(meta, proj);
}

/** Dictionnaire après application de `toApply` : le local tel que l'état le représenterait une fois les enregistrements distants appliqués. */
export const afterApply = (local, toApply) => ({ ...local, ...toApply });

const SINGLETONS = ['profile', 'week', 'day', 'plan'];
const POOL = [...SINGLETONS, 'meal/m1', 'meal/m2', 'meal/m3', 'food/f1', 'food/f2', 'edit/e1', 'del/d1', 'repl/r1/f1', 'future/z'];

/**
 * Un couple (local, distant) aléatoire : le local n'a que des enregistrements vivants de types connus (il vient d'être horodaté), le distant peut porter des pierres tombales ;
 * les valeurs viennent d'un petit ensemble, pour provoquer des valeurs égales, des désaccords et des singletons par défaut.
 */
export function randomPair(rand) {
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const value = () => pick(['DEFAULT', 'a', 'b', 'c']);
  const local = {};
  const remote = {};
  for (const key of POOL) {
    const isSingleton = SINGLETONS.includes(key);
    if (isSingleton || (key !== 'future/z' && rand() < 0.5)) local[key] = rec(NOW + Math.floor(rand() * 9_000), LOCAL, isSingleton ? value() : pick(['a', 'b']));
    if (rand() < 0.6) remote[key] = !isSingleton && rand() < 0.25 ? tomb(NOW - Math.floor(rand() * 9_000), REMOTE) : rec(NOW - Math.floor(rand() * 9_000), REMOTE, isSingleton ? value() : pick(['a', 'b']));
  }
  return { local, remote: rand() < 0.1 ? null : remote };
}

/** Mélange déterministe (Fisher-Yates) des entrées d'un dictionnaire : même contenu, autre ordre d'énumération. */
export function shuffled(dict, rand) {
  const list = Object.entries(dict);
  for (let i = list.length - 1; i > 0; i -= 1) { const j = Math.floor(rand() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return Object.fromEntries(list);
}

export { mulberry32 };
