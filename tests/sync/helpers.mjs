// tests/sync/helpers.mjs — outils des tests de synchronisation : horodatages de référence, enregistrements aléatoires, application d'une fusion
// et simulation du § 4.1 (3 appareils, 400 pas) avec le code du dépôt (ce fichier n'est pas un test).
import { createClock, formatT, newDeviceId, parseT } from '../../src/sync/hlc.js';
import { liveValues, merge, stamp, toRecordMap } from '../../src/sync/merge.js';
import { fingerprint, isDeletable } from '../../src/sync/records.js';
import { mulberry32 } from '../../src/planner/rng.js';

export { mulberry32 };

/** Appareils de référence du § 4.4 et horodatage `t(ms, compteur, appareil)`. */
export const A = 'aaaaaaaa';
export const B = 'bbbbbbbb';
export const C = 'cccccccc';
export const t = (ms, cnt, device) => formatT(ms, cnt, device);
export const live = (when, v) => ({ t: when, v });
export const dead = (when) => ({ t: when, x: 1 });

/** Table clé → enregistrement de l'horodatage `t` : l'enregistrement est déterminé par son horodatage (deux `t` égaux = le même enregistrement). */
const recordAt = (when) => (parseT(when).wall % 20 === 0 ? dead(when) : live(when, `v@${when}`));
const DEVICES = [A, B, C];
export const RECORD_KEYS = ['profile', 'meal/m1', 'meal/m2', 'meal/m3', 'food/f1', 'future/z'];

/** Dictionnaire aléatoire d'enregistrements (graine fixe) : horodatages tirés dans un petit ensemble pour provoquer des égalités et des conflits. */
export function randomRecords(rand, size = 5) {
  const out = {};
  for (let i = 0; i < size; i += 1) {
    const when = t(1000 + 10 * Math.floor(rand() * 6), Math.floor(rand() * 3), DEVICES[Math.floor(rand() * 3)]);
    out[RECORD_KEYS[Math.floor(rand() * RECORD_KEYS.length)]] = recordAt(when);
  }
  return out;
}

/** `meta` d'un dictionnaire d'enregistrements fusionnés : { t, h } pour un enregistrement vivant, { t, x: 1 } pour une pierre tombale. */
export const metaOf = (records) => Object.fromEntries(Object.entries(records).map(([key, r]) => [key, r.x ? { t: r.t, x: 1 } : { t: r.t, h: fingerprint(r.v) }]));

/** Applique une fusion à la projection d'un appareil `{ proj, meta }`, comme le fera le store : valeur et `meta` des seules clés gagnées par le distant. */
function applyMerged(dev, merged) {
  for (const [key, r] of Object.entries(merged)) {
    if (dev.meta[key]?.t === r.t) continue;
    if (r.x) dev.proj.delete(key); else dev.proj.set(key, structuredClone(r.v));
    dev.meta[key] = metaOf({ [key]: r })[key];
  }
}

const sameRecords = (a, b) => Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([key, r]) => r.t === b[key]?.t);
const maxT = (records) => Object.values(records).reduce((m, r) => (r.t > m ? r.t : m), '');

/** Horloge murale simple (la comparaison du § 4.1) : le temps du système, sans compteur ni lecture des horodatages distants. */
const wallClock = (deviceId, now) => ({ tick: () => formatT(Math.max(0, now()), 0, deviceId), recv() {} });

/** Profils de décalage d'horloge du § 4.1 : au départ et par saut. */
export const OFFSETS = { extreme: { startMs: 2 * 86_400_000, jumpMs: 30 * 60_000 }, realiste: { startMs: 120_000, jumpMs: 10_000 } };
const KEYS = ['profile', 'meal/m0', 'meal/m1', 'meal/m2', 'food/f0', 'edit/e0'];

/**
 * Simulation du § 4.1 : 3 appareils (`steps` pas ; temps réel +0 à 60 s par pas ; 10 % de bascules hors ligne, 4 % de sauts d'horloge). À chaque pas, un
 * appareil modifie (60 %, horodaté tout de suite par `stamp`) ou lit puis envoie (lecture au pas voulu, envoi à son pas suivant : un envoi sur une
 * révision périmée est un conflit, résolu par une relecture). À la fin, tous en ligne, 12 tours d'échanges.
 * Renvoie `{ converged, oracle, violations, modifications, pushes, conflicts }` : `violations` = modifications dont l'horodatage n'est pas supérieur à celui
 * que l'appareil connaissait pour la même clé ; `oracle` = pour chaque clé, le distant final porte le plus grand horodatage jamais produit.
 * `naive` : horloge murale simple au lieu de l'horloge hybride.
 */
export function simulate(seed, { startMs, jumpMs }, { naive = false, steps = 400 } = {}) {
  const rand = mulberry32(seed);
  const int = (n) => Math.floor(rand() * n);
  const span = (max) => Math.round((rand() * 2 - 1) * max);
  const world = { real: 1_700_000_000_000 };
  const remote = { records: {}, rev: 0 };
  const stats = { modifications: 0, violations: 0, pushes: 0, conflicts: 0 };
  const produced = {};
  let counter = 0;
  const devices = Array.from({ length: 3 }, () => {
    const dev = { id: newDeviceId(rand), offset: span(startMs), online: true, proj: new Map(), meta: {}, snap: null };
    const now = () => world.real + dev.offset;
    dev.clock = naive ? wallClock(dev.id, now) : createClock({ deviceId: dev.id, now });
    return dev;
  });

  const modify = (dev) => {
    const key = KEYS[int(KEYS.length)];
    if (dev.proj.has(key) && isDeletable(key) && rand() < 0.35) dev.proj.delete(key); else dev.proj.set(key, `${dev.id}#${counter++}`);
    const known = Object.fromEntries(Object.entries(dev.meta).map(([k, m]) => [k, m.t]));
    for (const key2 of stamp(dev.meta, dev.proj, dev.clock)) {
      const when = dev.meta[key2].t;
      stats.modifications += 1;
      if (known[key2] !== undefined && !(when > known[key2])) stats.violations += 1;
      if (produced[key2] === undefined || when > produced[key2]) produced[key2] = when;
    }
  };
  const read = () => ({ records: remote.records, rev: remote.rev });
  const cycle = (dev, first) => {
    let snap = first;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const { records, rev } = snap ?? read();
      snap = null;
      dev.clock.recv(maxT(records));
      const merged = merge(toRecordMap(dev.meta, dev.proj), records);
      applyMerged(dev, merged);
      if (sameRecords(merged, records)) return;
      stats.pushes += 1;
      if (rev !== remote.rev) { stats.conflicts += 1; continue; }
      remote.records = merged;
      remote.rev += 1;
      return;
    }
  };

  for (let i = 0; i < steps; i += 1) {
    world.real += int(60_001);
    if (rand() < 0.1) { const d = devices[int(3)]; d.online = !d.online; }
    if (rand() < 0.04) devices[int(3)].offset += span(jumpMs);
    const dev = devices[int(3)];
    if (rand() < 0.6) modify(dev);
    else if (dev.online) { if (dev.snap) { const s = dev.snap; dev.snap = null; cycle(dev, s); } else dev.snap = read(); }
  }
  for (const dev of devices) dev.online = true;
  for (let round = 0; round < 12; round += 1) for (const dev of devices) cycle(dev, null);

  const converged = devices.every((dev) => sameRecords(toRecordMap(dev.meta, dev.proj), remote.records) && [...liveValues(remote.records)].every(([k, v]) => dev.proj.get(k) === v));
  const keys = Object.keys(produced);
  const oracle = keys.length === Object.keys(remote.records).length && keys.every((k) => remote.records[k]?.t === produced[k]);
  return { converged, oracle, ...stats };
}
