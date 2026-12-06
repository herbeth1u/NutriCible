// src/store/sync-remote.js — aides de la connexion (sync-connect.js) : valeurs par défaut des singletons, lecture du fichier distant avec mise à niveau, échecs en résultats.
// Entrées : le fournisseur (lecture), le fichier distant (texte), l'horloge de src/sync/ ; les migrations de données locales (src/store/format/).
// Sorties : isDefault, migrateInMemory, pullRemote, failOf ; aucune écriture dans le stockage ni dans l'état.

import { emptyProfile } from '../calc.js';
import { FORMAT, STORED_KEYS, migrateLocal } from './format/migrations.js';
import { emptyDay } from '../day.js';
import { identityCodec } from '../sync/codec.js';
import { SyncError } from '../sync/errors.js';
import { parse } from '../sync/file.js';
import { statusMessage } from '../sync/messages.js';
import { fingerprint } from '../sync/records.js';
import { upgradeRemote } from '../sync/upgrade.js';

/** Valeur par défaut d'un singleton (§ 5.5) : le profil vide, « Ma journée » vide, ou null (semaine d'origine, pas de planning). Un appareil jamais renseigné n'efface rien. */
export function isDefault(key, value) {
  if (value === null || value === undefined) return true;
  const empty = key === 'profile' ? emptyProfile() : key === 'day' ? emptyDay() : null;
  return empty !== null && fingerprint(value) === fingerprint(empty);
}

/** Migration d'un état de format ancien : la chaîne MIGRATIONS des données locales (`migrateLocal`), sur une table en mémoire (§ 6.3). */
export function migrateInMemory(user, from, to) {
  if (to !== FORMAT) throw new RangeError(`migrateInMemory : seul le format courant (${FORMAT}) est un format d'arrivée`);
  const table = new Map(STORED_KEYS.map((k) => [k, user[k]]));
  table.set('dataFormat', from);
  migrateLocal({ get: (k) => table.get(k), set: (k, v) => { table.set(k, v); } });
  return Object.fromEntries(STORED_KEYS.map((k) => [k, table.get(k)]));
}

/** La mise à niveau du dépôt (§ 6.3) pour une horloge : `(records, fromFormat) → enregistrements au format courant`, celle que le moteur et la connexion appellent. */
export const upgradeWith = (clock) => (records, fromFormat) => upgradeRemote({ records, fromFormat, toFormat: FORMAT, migrate: migrateInMemory, clock }).records;

/** Échec typé → résultat { ok: false } : jamais le message d'origine (il pourrait citer le jeton), seulement le texte du § 5.4. */
export function failOf(e, now) {
  const kind = typeof e?.kind === 'string' && statusMessage(e.kind) !== null ? e.kind : 'server';
  return { ok: false, kind, message: statusMessage(kind, { retryAt: Number.isFinite(e?.retryAfterMs) ? now() + e.retryAfterMs : null }) };
}

/** Lit le fichier distant : `{ remote, rev, upgraded }` (`remote` null si absent ; l'ancien format est mis à niveau en mémoire) ; échec : SyncError ou `{ kind: 'blocked' }`. */
export async function pullRemote(provider, clock) {
  const res = await provider.pull(null);
  if (res?.status === 'empty') return { remote: null, rev: null, upgraded: false };
  if (res?.status !== 'ok') throw new SyncError('server', 'Réponse de lecture inattendue.');
  const file = parse(identityCodec.decode(res.text), { dataFormat: FORMAT });
  if (file.status === 'invalid') throw new SyncError('format', 'Fichier distant non reconnu.');
  if (file.status === 'blocked') throw Object.assign(new Error('format plus récent'), { kind: 'blocked' });
  if (file.status === 'ok') return { remote: file.records, rev: res.rev ?? null, upgraded: false };
  return { remote: upgradeWith(clock)(file.records, file.dataFormat), rev: res.rev ?? null, upgraded: true };
}
