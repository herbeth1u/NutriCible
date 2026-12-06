// src/store/sync-test.js — « Tester la connexion » : contrôle du dépôt et lecture du fichier distant, sans rien écrire (ni dépôt, ni stockage, ni état).
// Entrées : { repo, token } saisis (le jeton enregistré sert si le champ est vide pour le même dépôt) ; `sync-conn` du stockage ; le fournisseur de src/sync/.
// Sorties : testSync → { ok: true, empty, count } ou { ok: false, kind, message } (textes du § 5.4, jamais le jeton).

import { newDeviceId, createClock } from '../sync/hlc.js';
import { SyncError } from '../sync/errors.js';
import { cleanToken, normalizeRepo } from '../sync/params.js';
import { createProvider } from '../sync/providers/index.js';
import { failOf, pullRemote } from './sync-remote.js';
import { readConn } from './sync.js';

const fail = (kind, message) => ({ ok: false, kind, message });

/**
 * Essaie les paramètres saisis : `check` (dépôt joignable, jeton valable, dépôt privé), puis lecture du fichier distant (contrôles de format du § 6.3).
 * `count` : nombre d'éléments vivants du fichier (pierres tombales exclues) ; `empty` : fichier absent (il sera créé à la connexion).
 * `deps` (tests) : `provider`, `now`.
 */
export async function testSync({ repo, token } = {}, deps = {}) {
  const now = deps.now ?? (() => Date.now());
  const name = normalizeRepo(repo);
  if (!name) return fail('invalid', 'Dépôt invalide : saisis « propriétaire/nom-du-dépôt ».');
  const known = readConn();
  const secret = cleanToken(token) || (known?.repo === name ? known.token : '');
  if (!secret) return fail('invalid', "Jeton d'accès manquant : colle le jeton créé pour ce dépôt.");
  const provider = deps.provider ?? createProvider({ provider: 'github', repo: name, token: secret }, { fetch: (...args) => globalThis.fetch(...args), label: 'test' });
  try {
    if ((await provider.check())?.isPrivate !== true) throw new SyncError('public', 'Dépôt public.');
    const { remote } = await pullRemote(provider, createClock({ deviceId: newDeviceId(), now }));
    return { ok: true, empty: remote === null, count: remote === null ? 0 : Object.values(remote).filter((r) => !r.x).length };
  } catch (e) {
    return failOf(e, now);
  }
}
