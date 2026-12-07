# src/components/sync/

Interface de la synchronisation entre appareils : un indicateur dans l'en-tête, visible sur tous les onglets, le dialogue qui règle le dépôt et le jeton, et le dialogue « Historique » qui liste les versions et restaure des catégories. La logique (connexion, test, déconnexion, copie de sécurité) est dans `src/store/` ; ces composants n'appellent que le store et les fonctions pures de `src/sync/params.js`.

- `labels.js` : fonctions pures, testées par `tests/sync/ui-labels.test.mjs` : tableau des sept états (icône, libellé court, texte complet, teinte), `relativeTime`, `describe`, annonceur de la zone `role="status"`, texte du test de connexion. Exports : `STATES`, `relativeTime`, `syncedText`, `describe`, `createAnnouncer`, `testResultText`, `dateTimeText`.
- `SyncIndicator.js` : bouton d'état de l'en-tête (libellé court masqué sous 640 px, `aria-label` et `title` complets, heure relative rafraîchie toutes les 30 s onglet visible) ; ouvre le dialogue `sync`.
- `SyncDialog.js` : dialogue « Synchronisation » : statut, champs dépôt et jeton (jamais réaffiché), tester, enregistrer, réessayer, reprendre une connexion interrompue, mise à jour requise, se déconnecter, restaurer la copie de sécurité, aide en quatre lignes.

- `history-labels.js` : fonctions pures, testées par `tests/sync/history-labels.test.mjs` : ligne d'une version (date, sujet, appareil, trois puces au plus), `aria-label` d'une ligne, textes des états sans liste, cases cochées d'office, repli des lignes, ajout d'une page sans doublon, annonces. Exports : `versionLine`, `versionAriaLabel`, `differenceText`, `restoreLabel`, `checkedByDefault`, `folded`, `mergeEntries`, `listAnnouncement`, `moreAnnouncement`, `UNAVAILABLE`, `HELP`, `EMPTY`, `LOADING`, `IDENTICAL`, `SAVED_NOTE`, `BULLETS_MAX`, `FOLD_AFTER`.
- `HistoryDialog.js` : dialogue « Historique » : liste paginée (une ligne par version, « Voir plus »), états chargement, échec, vide, sans synchro, autre onglet ; prop facultative `focus` (catégorie cochée d'office). Appelle `historyAvailable` et `loadHistory` du store.
- `HistoryVersion.js` : panneau d'une version (remplace la liste dans le même dialogue) : une case par catégorie avec ses différences, « Restaurer la sélection » ; appelle `previewVersion` et `restoreVersion` du store.

Les styles sont dans `src/styles/sync.css`. Les dialogues s'enregistrent sous les clés `sync` et `history` dans `DIALOGS` de `App.js`.
