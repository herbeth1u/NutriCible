// tests/sync/store-history-helpers.mjs — outils des tests d'historique et de restauration du store : application synchronisée prête à l'emploi, versions fabriquées (ce fichier n'est pas un test).
import { memory, boot, setConn, setup } from './store-harness.mjs';
import { nextTick } from '../../src/vue.js';
import { DATA_FORMAT, remoteText } from './engine-helpers.mjs';

export const ALL = ['plan', 'week', 'day', 'profile', 'meals', 'foods', 'recueil'];
/** Nombre d'appels d'un type (`history`, `readVersion`, `push`…) reçus par un fournisseur en mémoire. */
export const ops = (provider, op) => provider.calls.filter((c) => c.op === op).length;

/**
 * Une application synchronisée : stockage vide, paramètres posés, moteur démarré, premier cycle terminé. Renvoie `{ S, provider, timers, box, deps, settle, change, entries }` :
 * `change(fn)` exécute une modification puis laisse le cycle d'envoi se terminer ; `entries()` = la première page d'historique.
 */
export async function start(extra = {}) {
  memory.clear();
  const S = await boot();
  S.state.planUndo = null; // l'état est partagé entre les tests d'un même fichier
  setConn();
  const env = setup(extra);
  S.startSync(env.deps);
  await env.settle();
  const change = async (fn) => { fn(); await nextTick(); await env.settle(); };
  return { S, ...env, provider: env.deps.provider, change, entries: async () => (await S.loadHistory({ page: 1 })).entries };
}

/** Ajoute à l'historique une version fabriquée (enregistrements d'un format donné, ou texte brut), sans toucher au fichier courant ; renvoie son identifiant. */
export function addVersion(provider, records, { dataFormat = DATA_FORMAT, message = 'Version fabriquée', text } = {}) {
  const id = (provider.versions.length + 1).toString(16).padStart(40, 'e');
  provider.versions.push({ id, at: Date.UTC(2026, 11, 1) + provider.versions.length * 60_000, message, text: text ?? remoteText(records, dataFormat) });
  return id;
}
