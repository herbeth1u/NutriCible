// src/sync/providers/index.js — registre des fournisseurs de synchronisation et fabrique `createProvider` ; ajouter un fournisseur = un fichier ici + une ligne dans le registre.
// Entrées : `conn` = { provider, … } (le paramètre saisi par l'utilisateur, clé `sync-conn`) et `deps` = { fetch, label } (injectés).
// Sorties : providers (le registre), createProvider(conn, deps) → un fournisseur conforme à l'interface ci-dessous.

import { createGithubProvider } from './github.js';

/*
 * Interface d'un fournisseur. Toutes les méthodes sont asynchrones ; tout échec est une `SyncError` (src/sync/errors.js).
 *
 *   id                      identifiant dans le registre (texte).
 *   check()                 → { ok: true, isPrivate }  Le dépôt est-il joignable, et privé ? Le moteur refuse d'écrire tant que `isPrivate` est faux.
 *   pull(rev | null)        → { status: 'unchanged' }                  rien n'a changé depuis `rev`, aucune donnée transférée ;
 *                           | { status: 'empty' }                      le fichier n'existe pas encore ;
 *                           | { status: 'ok', text, rev }              le contenu et sa révision.
 *   push(text, rev | null, { keepalive, message }?)  → { rev }  Écrit le fichier. `rev` = révision de la dernière lecture (null : le fichier ne doit pas exister).
 *                           `keepalive: true` (départ de page, corps de 60 000 octets au plus) : la requête doit survivre à la fermeture de la page.
 *                           `message` : texte à mettre en commit (sujet, ligne vide, puces) ; le fournisseur y ajoute lui-même `\n\nAppareil : <label>` quand il a un
 *                           label. Sans message (ou vide), le message reste `sync <label>` (`sync` sans label). Un fournisseur qui ne tient pas de commits l'ignore.
 *                           Révision périmée ou fichier déjà présent → SyncError 'conflict'.
 *
 * Capacité facultative « historique » (les deux méthodes ensemble ; sans elle, l'application reste entièrement utilisable, seul l'écran d'historique manque) :
 *   history({ page = 1, perPage = HISTORY_PAGE_SIZE })  → { entries: [{ id, at, message }], hasMore }  Versions du fichier, de la plus récente à la plus ancienne ;
 *                           `id` identifie une version (GitHub : sha de commit de 40 caractères hexadécimaux), `at` = sa date (ms), `message` = son message brut.
 *                           `page` (entier ≥ 1) et `perPage` (entier de 1 à 100) invalides : TypeError, sans requête. Un dépôt sans version : liste vide.
 *   readVersion(id)         → { text }  Contenu du fichier à cette version ; un `id` invalide : TypeError, sans requête ; version introuvable : SyncError 'notfound'.
 *
 * `rev` est opaque pour le moteur : il la garde telle que reçue et la repasse au fournisseur (pour GitHub : { sha, etag }).
 * Un fournisseur doit passer la suite de contrat `tests/sync/provider-contract.mjs`.
 */

/** Registre : identifiant → fabrique `(conn, deps) → fournisseur`. */
export const providers = Object.freeze({ github: createGithubProvider });

export function createProvider(conn, deps) {
  const id = conn?.provider;
  if (typeof id !== 'string' || !Object.hasOwn(providers, id)) {
    throw new Error(`Fournisseur de synchronisation inconnu : « ${String(id).slice(0, 40)} » (disponibles : ${Object.keys(providers).join(', ')}).`);
  }
  return providers[id](conn, deps);
}
