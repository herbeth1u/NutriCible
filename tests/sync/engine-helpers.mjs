// tests/sync/engine-helpers.mjs — banc d'essai du moteur : un appareil complet (horloge, port d'état simulé, plafond, moteur) sur un fournisseur en mémoire (ce fichier n'est pas un test).
import { sanitizeUser } from '../../src/store/format/sanitize.js';
import { identityCodec } from '../../src/sync/codec.js';
import { createEngine } from '../../src/sync/engine.js';
import { SyncError } from '../../src/sync/errors.js';
import { serialize } from '../../src/sync/file.js';
import { createClock } from '../../src/sync/hlc.js';
import { createLimiter } from '../../src/sync/limiter.js';
import { createFakeEnv, createFakeTimers } from './fake-timers.mjs';
import { createMemoryProvider } from './helpers.mjs';

export const DATA_FORMAT = 8;

/** Texte d'un fichier distant écrit par « un autre appareil » : `records` = clé → { t, v } ou { t, x: 1 }. */
export const remoteText = (records, dataFormat = DATA_FORMAT) => serialize(records, { dataFormat });

/**
 * Port d'état simulé, comme le fera le store : `snapshot()` rend l'état courant, `apply(partiel)` remplace des champs de premier niveau en passant par
 * `sanitizeUser` (les valeurs invalides disparaissent), `readSync()` / `writeSync(obj)` simulent la clé `sync` (`port.full = true` : le stockage refuse).
 * `port.edit(fn)` modifie l'état en place (une modification de l'utilisateur), `port.saved()` rend la dernière clé `sync` écrite.
 */
function createFakePort(user, saved = {}) {
  let state = structuredClone(user);
  let sync = structuredClone(saved);
  const port = {
    full: false, writes: 0, applied: [],
    snapshot: () => state,
    apply(partial) { port.applied.push(Object.keys(partial)); state = sanitizeUser({ ...state, ...structuredClone(partial) }); },
    readSync: () => structuredClone(sync),
    writeSync(obj) { if (port.full) return false; sync = structuredClone(obj); port.writes += 1; return true; },
    edit(fn) { fn(state); },
    saved: () => structuredClone(sync),
  };
  return port;
}

/**
 * Enveloppe d'un fournisseur : journalise chaque appel (`log` : { op, at, args }), simule une coupure (`net.offline` : `network`) et un dépôt qui change de
 * visibilité (`net.isPrivate`, `null` = celle du fournisseur). Les appels coupés sont journalisés aussi (la requête a bien été émise).
 */
function wrapProvider(inner, now) {
  const log = [];
  const net = { offline: false, isPrivate: null };
  const enter = (op, args) => { log.push({ op, at: now(), args }); if (net.offline) throw new SyncError('network', 'coupure simulée'); };
  return {
    id: inner.id, log, net, inner,
    async check() { enter('check', []); const res = await inner.check(); return net.isPrivate === null ? res : { ok: true, isPrivate: net.isPrivate }; },
    async pull(rev) { enter('pull', [rev]); return inner.pull(rev); },
    async push(...args) { enter('push', args); return inner.push(...args); },
    ...(typeof inner.history === 'function' ? {
      async history(...args) { enter('history', args); return inner.history(...args); },
      async readVersion(...args) { enter('readVersion', args); return inner.readVersion(...args); },
    } : {}),
  };
}

/**
 * Un appareil prêt à l'emploi. Options : `user` (état de départ), `saved` (clé `sync`), `inner` (fournisseur en mémoire, partagé entre appareils pour en simuler plusieurs),
 * `timers` (horloge virtuelle partagée), `offsetMs` (décalage de l'horloge murale ; `device.skew.ms` pour le changer), `deviceId`, `random` (tirage du recul ; 0,5 = sans gigue),
 * `env` (page simulée), `dataFormat`, `upgrade` (fabrique `(horloge) → (enregistrements, formatDeDépart) → enregistrements`, comme l'adaptateur du store). Renvoie `{ engine, port, timers, inner, api, log, net, clock, env, limiter, skew, deviceId }`.
 */
export function createDevice({ user, saved = {}, inner, timers = createFakeTimers(), offsetMs = 0, deviceId = 'aaaaaaaa', random = () => 0.5, env = createFakeEnv(), dataFormat = DATA_FORMAT, upgrade = null } = {}) {
  const wait = (ms) => new Promise((resolve) => { timers.setTimer(resolve, ms); });
  const memory = inner ?? createMemoryProvider({ wait });
  const api = wrapProvider(memory, timers.now);
  const skew = { ms: offsetMs };
  const clock = createClock({ deviceId, now: () => timers.now() + skew.ms, state: saved.clock });
  const limiter = createLimiter({ now: timers.now });
  const port = createFakePort(user, { v: 1, deviceId, repo: 'moi/depot', ...saved });
  const engine = createEngine({ provider: api, codec: identityCodec, clock, port, limiter, now: timers.now, timers, dataFormat, upgrade: upgrade ? upgrade(clock) : null, env, random });
  return { engine, port, timers, inner: memory, api, log: api.log, net: api.net, clock, env, limiter, skew, deviceId };
}

/** Clone d'un repas avec un nouvel identifiant et un nouveau nom : une modification typique de l'utilisateur. */
export const mealCopy = (user, id, name) => ({ ...structuredClone(user.meals[0]), id, name });

/** Appels du journal d'un appareil, par type : `calls(device, 'push')`. */
export const calls = (device, op) => device.log.filter((c) => c.op === op);
