// src/store/sync-history.js — historique de la synchronisation dans le store : liste des versions, aperçu par catégorie, restauration d'une version.
// Entrées : le moteur de synchronisation (src/store/sync.js : lecture de l'historique derrière le plafond de requêtes) et l'état utilisateur courant (createPort().snapshot()).
// Sorties : historyAvailable, loadHistory, previewVersion, restoreVersion ; jamais d'écriture dans git : une restauration est une modification locale ordinaire que le cycle normal envoie.

import { createClock, newDeviceId } from '../sync/hlc.js';
import { parse } from '../sync/file.js';
import { diffRecords } from '../sync/history.js';
import { kindOf } from '../sync/records.js';
import { CATEGORIES, diffCategories, recordsOfUser, restoreKeys } from '../sync/restore.js';
import { FORMAT } from './format/migrations.js';
import { plain, state } from './state.js';
import { createPort, syncEngine } from './sync.js';
import { failOf, upgradeWith } from './sync-remote.js';
import { toast } from './ui.js';

/** Champ de premier niveau de l'état utilisateur où vit chaque type de clé, dans l'ordre d'écriture. */
const FIELD_OF = { profile: 'profile', meal: 'meals', food: 'foods', edit: 'foodEdits', del: 'deletedFoods', repl: 'replacements', week: 'week', day: 'day', plan: 'plan' };
const FIELDS = Object.values(FIELD_OF);
const CACHE_MAX = 3;
const MESSAGES = {
  off: "La synchronisation n'est pas configurée : l'historique n'est pas disponible.",
  otherTab: 'Un autre onglet synchronise : ouvre l\'historique depuis cet onglet.',
  unsupported: 'Ce fournisseur de synchronisation ne garde pas d\'historique.',
  blocked: "Cette version a été écrite par une version plus récente de NutriCible : mets l'application à jour pour la restaurer.",
  invalid: 'Version ou catégorie inconnue : rien n\'a été restauré.',
};

const now = () => Date.now();
const fail = (kind) => ({ ok: false, kind, message: MESSAGES[kind] });
/** Une exception → résultat d'échec : argument refusé par le fournisseur (TypeError) = `invalid` ; sinon le texte prévu pour le `kind` de l'erreur, jamais le message d'origine. */
const failure = (e) => (e instanceof TypeError || e instanceof RangeError ? fail('invalid') : failOf(e, now));

/** Les 3 dernières versions lues (id → enregistrements), en mémoire seulement et propres à un moteur : jamais écrites, jamais synchronisées. */
const cache = { engine: null, versions: new Map() };

/** Les données d'une version sont-elles accessibles ici ? `{ ok: true }` ou `{ ok: false, reason }` : `off` (aucune synchro), `otherTab` (un autre onglet la porte), `unsupported`. */
export function historyAvailable() {
  const engine = syncEngine();
  if (!engine) return { ok: false, reason: state.sync.otherTab ? 'otherTab' : 'off' };
  return engine.canHistory ? { ok: true } : { ok: false, reason: 'unsupported' };
}

/** Moteur utilisable, ou l'échec à renvoyer. */
function usable() {
  const avail = historyAvailable();
  return avail.ok ? { engine: syncEngine() } : { failed: fail(avail.reason) };
}

/** Une page d'historique : `{ ok: true, entries: [{ id, at, message }], hasMore }` (du plus récent au plus ancien) ou `{ ok: false, kind, message }`. */
export async function loadHistory({ page = 1 } = {}) {
  const { engine, failed } = usable();
  if (failed) return failed;
  if (!Number.isInteger(page) || page < 1) return fail('invalid');
  try {
    const { entries, hasMore } = await engine.history(page);
    return { ok: true, entries, hasMore };
  } catch (e) { return failure(e); }
}

/** Enregistrements d'une version (cache, sinon une lecture) migrés au format courant : `{ ok: true, records }` ou un échec (`format`, `blocked`, ou celui de la lecture). */
async function versionRecords(engine, id) {
  if (cache.engine !== engine) { cache.engine = engine; cache.versions.clear(); }
  if (cache.versions.has(id)) {
    const hit = cache.versions.get(id);
    cache.versions.delete(id); cache.versions.set(id, hit); // la plus récemment utilisée en dernier
    return { ok: true, records: hit };
  }
  try {
    const { text } = await engine.readVersion(id);
    const file = parse(text, { dataFormat: FORMAT });
    if (file.status === 'invalid') return failOf({ kind: 'format' }, now);
    if (file.status === 'blocked') return fail('blocked');
    const clock = createClock({ deviceId: newDeviceId(), now }); // horloge jetable : la version n'est jamais réécrite
    const records = file.status === 'upgrade' ? upgradeWith(clock)(file.records, file.dataFormat) : file.records;
    cache.versions.set(id, records);
    if (cache.versions.size > CACHE_MAX) cache.versions.delete(cache.versions.keys().next().value);
    return { ok: true, records };
  } catch (e) { return failure(e); }
}

/** Ce que changerait la restauration de chaque catégorie : `{ ok: true, id, categories }` (résultat de `diffCategories`) ou un échec. */
export async function previewVersion(id) {
  const { engine, failed } = usable();
  if (failed) return failed;
  const got = await versionRecords(engine, id);
  return got.ok ? { ok: true, id, categories: diffCategories(createPort().snapshot(), got.records) } : got;
}

/**
 * Restaure les catégories `categoryIds` de la version `id` comme une modification locale ordinaire : valeurs écrites par `createPort().apply(…, { notify: true })`
 * (horodatage et envoi par le cycle normal), jamais d'appel au fournisseur pour écrire. `{ ok: true, restored, changed }` : `changed` = champs d'état écrits.
 * Une restauration du planning garde l'ancien dans « Annuler » (un niveau, en mémoire).
 */
export async function restoreVersion(id, categoryIds) {
  const { engine, failed } = usable();
  if (failed) return failed;
  const ids = Array.isArray(categoryIds) ? categoryIds : [];
  if (ids.some((c) => !CATEGORIES.some((known) => known.id === c))) return fail('invalid');
  const got = await versionRecords(engine, id);
  if (!got.ok) return got;
  const port = createPort();
  const snapshot = port.snapshot();
  let next;
  try { next = restoreKeys(snapshot, got.records, ids); } catch (e) { return failure(e); }
  // Les champs touchés se déduisent des clés qui changent, pas de la comparaison des champs entiers : `fromRecords` range repas et aliments par identifiant,
  // l'état local non, et un champ identique par son contenu mais autrement ordonné serait réécrit pour rien (une catégorie en toucherait une autre).
  const touched = new Set(diffRecords(recordsOfUser(snapshot), recordsOfUser(next)).map((change) => FIELD_OF[kindOf(change.key)]));
  const fields = FIELDS.filter((f) => touched.has(f));
  if (fields.length === 0) {
    toast("Rien à restaurer : l'état actuel est déjà identique.");
    return { ok: true, restored: [], changed: 0 };
  }
  const before = plain(state.plan);
  port.apply(Object.fromEntries(fields.map((f) => [f, next[f]])), { notify: true });
  if (fields.includes('plan') && before !== null) state.planUndo = { plan: before, label: 'restauration du planning' };
  toast(`Restauré : ${CATEGORIES.filter((c) => ids.includes(c.id)).map((c) => c.label).join(', ')}.`);
  return { ok: true, restored: ids, changed: fields.length };
}
