// tests/sync/store-connect-helpers.mjs — outillage des tests de connexion (lot 5) : journal des écritures du stockage et des appels réseau, photographie de l'état, dépôt distant garni (ce fichier n'est pas un test).
// À importer APRÈS store-harness.mjs (qui installe le faux stockage).
import { memory, KEY, CONN, boot, setup } from './store-harness.mjs';
import { parse, serialize } from '../../src/sync/file.js';
import { toRecords } from '../../src/sync/records.js';
import { emptyDay } from '../../src/day.js';
import { emptyProfile } from '../../src/calc.js';
import { stampedAt } from './connect-helpers.mjs';

const PREFIX = KEY('');

/** Journal ordonné : `net:<op>` pour chaque appel du fournisseur, `set:<clé>` / `rm:<clé>` pour chaque écriture du stockage. Appeler `stop()` ensuite. */
export function trace(provider) {
  const log = [];
  const ls = globalThis.localStorage;
  const { setItem, removeItem } = ls;
  ls.setItem = (k, v) => { log.push(`set:${k.slice(PREFIX.length)}`); setItem.call(ls, k, v); };
  ls.removeItem = (k) => { log.push(`rm:${k.slice(PREFIX.length)}`); removeItem.call(ls, k); };
  const originals = {};
  for (const op of ['check', 'pull', 'push']) {
    originals[op] = provider[op];
    provider[op] = (...args) => { log.push(`net:${op}`); return originals[op].apply(provider, args); };
  }
  return { log, stop() { ls.setItem = setItem; ls.removeItem = removeItem; Object.assign(provider, originals); } };
}

/** Photographie complète : tout le stockage et l'état publié (utilisateur, journée, planning, état de synchronisation). */
export const photo = (S) => ({ storage: [...memory].sort(([a], [b]) => (a < b ? -1 : 1)), user: JSON.stringify(S.state.user), day: JSON.stringify(S.state.day), plan: JSON.stringify(S.state.plan), sync: JSON.stringify(S.state.sync) });

export const userOf = (o = {}) => ({ profile: emptyProfile(), meals: [], foods: [], foodEdits: {}, deletedFoods: [], replacements: {}, week: null, day: emptyDay(), plan: null, ...o });

/** Repas valide du dépôt, bâti sur un aliment du recueil. */
export const remoteMeal = (id, name) => ({ id, name, category: 'Dîner', tags: [], time: 5, notes: '', prep: '', variant: '', items: [['aliment-recueil-01', 50]], internal: [] });

/** Garnit le dépôt en mémoire avec l'état `user`, horodaté par un autre appareil à `ms` (format courant par défaut) ; renvoie les enregistrements. */
export function fillRemote(provider, user, { ms = 1_700_000_000_000 - 60_000, dataFormat = 8 } = {}) {
  const records = stampedAt(user, ms, 'bbbbbbbb');
  provider.writeRemote(serialize(records, { dataFormat }));
  return records;
}

export { toRecords };

/** Dépose un état utilisateur dans le stockage AVANT `boot()` : la « page » le charge comme des données déjà présentes sur l'appareil. */
export function seed(user) {
  memory.clear();
  for (const k of ['profile', 'meals', 'foods', 'foodEdits', 'deletedFoods', 'replacements', 'week', 'day', 'plan']) if (user[k] !== undefined) memory.set(KEY(k), JSON.stringify(user[k]));
  memory.set(KEY('dataFormat'), '8');
}

export const INPUT = { repo: CONN.repo, token: CONN.token };
export const NOW = 1_700_000_000_000; // l'heure des minuteurs simulés
export const ids = (list) => list.map((x) => x.id);
export const remoteRecords = (provider) => parse(provider.remote().text, { dataFormat: 8 });
export const ops = (provider) => provider.calls.map((c) => c.op);

/** Page démarrée sur un appareil qui a déjà `local` ; dépôt garni de `remote` si fourni (horodaté à `ms`). */
export async function page(local, { remote, ms } = {}) {
  seed(local ?? userOf());
  const S = await boot();
  const env = setup();
  if (remote) fillRemote(env.provider, remote, ms === undefined ? {} : { ms });
  return { S, ...env };
}
