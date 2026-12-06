# src/components/sync/

Interface de la synchronisation entre appareils (spécifications § 7) : un indicateur dans l'en-tête, visible sur tous les onglets, et le dialogue qui règle le dépôt et le jeton. La logique (connexion, test, déconnexion, copie de sécurité) est dans `src/store/` ; ces composants n'appellent que le store et les fonctions pures de `src/sync/params.js`.

- `labels.js` : fonctions pures, testées par `tests/sync/ui-labels.test.mjs` : tableau des sept états (icône, libellé court, texte complet, teinte), `relativeTime`, `describe`, annonceur de la zone `role="status"`, texte du test de connexion. Exports : `STATES`, `relativeTime`, `syncedText`, `describe`, `createAnnouncer`, `testResultText`, `dateTimeText`.
- `SyncIndicator.js` : bouton d'état de l'en-tête (libellé court masqué sous 640 px, `aria-label` et `title` complets, heure relative rafraîchie toutes les 30 s onglet visible) ; ouvre le dialogue `sync`.
- `SyncDialog.js` : dialogue « Synchronisation » : statut, champs dépôt et jeton (jamais réaffiché), tester, enregistrer, réessayer, reprendre une connexion interrompue, mise à jour requise, se déconnecter, restaurer la copie de sécurité, aide en quatre lignes.

Les styles sont dans `src/styles/sync.css`. Le dialogue s'enregistre sous la clé `sync` dans `DIALOGS` de `App.js`.
