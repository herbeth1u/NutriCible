// tests/sync/store-harness.mjs — banc d'essai de l'intégration de la synchronisation au store : stockage factice, chargement de data/, « page » rechargée,
// fournisseur en mémoire et minuteurs simulés (ce fichier n'est pas un test). À importer AVANT le store : il installe le faux `localStorage`.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEngine } from '../../src/sync/engine.js';
import { createFakeTimers, createMemoryProvider } from './helpers.mjs';

export const memory = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => (memory.has(k) ? memory.get(k) : null), setItem: (k, v) => { memory.set(k, String(v)); }, removeItem: (k) => { memory.delete(k); } },
});

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data');
export const load = async (file) => JSON.parse(await readFile(join(DATA, file), 'utf8'));
export const KEY = (k) => `nutricible:v1:${k}`;
export const stored = (k) => (memory.has(KEY(k)) ? JSON.parse(memory.get(KEY(k))) : undefined);
export const CONN = { provider: 'github', repo: 'octo/prive', token: 'ghp_FAKE0123456789abcdefTOKEN' };
export const setConn = (conn = CONN) => memory.set(KEY('sync-conn'), JSON.stringify(conn));

let pages = 0;
/** Une page « rechargée » : nouvelle instance de la façade du store, initialisée depuis le stockage. */
export async function boot() {
  pages += 1;
  const S = await import(`../../src/store.js?sync=${pages}`);
  S.stopSync(); // le moteur d'un test précédent (échoué avant son nettoyage) ne doit pas survivre
  await S.init(load);
  assert.equal(S.state.error, '');
  return S;
}

/** Dépendances de `startSync` : fournisseur en mémoire, minuteurs et horloge simulés, aucune page, aucun verrou. `box.notify` compte les `notifyChange` du moteur. */
export function setup(extra = {}) {
  const timers = createFakeTimers();
  const provider = createMemoryProvider({ wait: (ms) => new Promise((resolve) => { timers.setTimer(resolve, ms); }) });
  const box = { notify: 0, engine: null };
  const wrap = (cfg) => {
    const engine = createEngine(cfg);
    box.engine = engine;
    return { ...engine, notifyChange() { box.notify += 1; engine.notifyChange(); } };
  };
  const deps = { provider, timers, now: timers.now, env: null, locks: null, createEngine: wrap, ...extra };
  return { timers, provider, box, deps, settle: (ms = 2000) => timers.advance(ms) };
}

/** Repas perso valide, construit sur le premier aliment du recueil. */
export const mealDef = (S, name) => ({ name, category: 'Déjeuner', tags: [], time: 10, notes: '', prep: '', variant: '', items: [[S.foods.value[0].id, 100]], internal: [] });
