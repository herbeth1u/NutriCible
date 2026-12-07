# src/sync/

Synchronisation entre appareils. Le noyau est fait de fonctions pures (aucun DOM, aucun store, aucun réseau, aucun stockage) : l'état utilisateur est projeté en enregistrements indépendants, chacun horodaté par une horloge hybride ; par enregistrement, le plus grand horodatage gagne, pierres tombales comprises. Le fournisseur (`providers/`) est le seul module qui parle au réseau, par un `fetch` injecté ; aucune requête n'est émise tant qu'aucun paramètre de synchronisation n'est enregistré. Le moteur (`engine.js` et ses modules) pilote les cycles de synchronisation ; il ne connaît ni le store, ni le DOM, ni le réseau : le fournisseur, le codec, l'horloge, le port d'état, le temps, les minuteurs et l'environnement de la page lui sont injectés. La première connexion (réconciliation, mise à niveau du dépôt, nettoyage des paramètres) est elle aussi faite de fonctions pures. L'intégration au store est dans `src/store/sync.js` et `src/store/sync-connect.js`. Fonctionnement, algorithme, états et évolution du format : `docs/synchronisation.md`.

- `config.js` : constantes (périodes, plafonds, recul, chemin et format du fichier distant). Exports : `POLL_MS`, `PUSH_DEBOUNCE_MS`, `MIN_WRITE_GAP_MS`, `MAX_REQ_PER_MIN`, `MAX_CONFLICT_RETRIES`, `BACKOFF_BASE_MS`, `BACKOFF_MAX_MS`, `RATELIMIT_MIN_WAIT_MS`, `FOCUS_THROTTLE_MS`, `REPO_CHECK_MS`, `REQUEST_TIMEOUT_MS`, `SYNC_PATH`, `SYNC_FORMAT`, `HISTORY_PAGE_SIZE`, `SUBJECT_MAX`, `MESSAGE_MAX_LINES`.
- `hlc.js` : horloge hybride, horodatages `<ms sur 13 chiffres>.<compteur hex>.<appareil>` comparables comme des chaînes. Exports : `createClock`, `parseT`, `formatT`, `newDeviceId`.
- `records.js` : projection état utilisateur ↔ enregistrements (`meal/<id>`, `food/<id>`, `edit/<id>`, `del/<id>`, `repl/<repas>/<aliment>` et les singletons `profile`, `week`, `day`, `plan`), JSON canonique, empreinte. Exports : `toRecords`, `fromRecords`, `kindOf`, `isDeletable`, `canonical`, `fingerprint`.
- `merge.js` : horodatage des changements locaux et fusion. Exports : `stamp`, `merge`, `liveValues`, `toRecordMap`.
- `history.js` : historique, fonctions pures : différences entre deux versions du fichier, libellés des changements en français, message de commit parlant (sujet, puces) et lecture d'un message, ancien `sync <appareil>` compris. Exports : `diffRecords`, `planChange`, `describe`, `commitMessage`, `parseCommitMessage`.
- `restore.js` : catégories de restauration (planning, semaine type, « Ma journée », profil, repas perso, aliments perso, modifications du recueil), aperçu de ce que changerait une restauration et état restauré par catégories. Exports : `CATEGORIES`, `categoryOf`, `recordsOfUser`, `restoreKeys`, `diffCategories`.
- `file.js` : fichier distant `nutricible-sync.json` (un enregistrement par ligne) et contrôles de format. Exports : `serialize`, `parse`.
- `errors.js` : erreur typée du moteur et des fournisseurs, `kind` parmi `auth`, `notfound`, `public`, `conflict`, `ratelimit`, `network`, `server`, `format`. Exports : `SyncError`.
- `codec.js` : transformation du texte avant l'envoi et après la lecture (identité en v1, crochet d'un futur chiffrement). Export : `identityCodec`.
- `limiter.js` : plafond de requêtes (20 par minute glissante, 1 s entre deux écritures) et recul exponentiel avec aléa. Exports : `createLimiter`, `backoffMs`.
- `triggers.js` : déclencheurs d'un cycle (poll de 20 s suspendu onglet caché ou hors ligne, focus, retour en ligne, avec limitation de 2 s ; un retour en ligne limité est rejoué à la fin de la fenêtre), départ de page et passage hors ligne. Export : `attachTriggers`.
- `messages.js` : textes d'erreur et de statut en français. Exports : `statusMessage`.
- `cycle.js` : un cycle de synchronisation (horodater, lire, fusionner, appliquer, envoyer avec un message de commit parlant, rejouer sur conflit) et l'état de session qui le suit ; un dépôt d'un ancien format est migré (fonction `upgrade` injectée) puis réécrit, un dépôt d'un format plus récent est lu seulement (`blocked`). Exports : `newSession`, `runCycle`, `stampLocal`.
- `engine.js` : machine d'états (`off`, `syncing`, `idle`, `pending`, `offline`, `error`, `blocked`), file de demandes, minuteurs de reprise, vérification périodique du dépôt privé. Export : `createEngine` (`start`, `stop`, `notifyChange`, `syncNow`, `getStatus`, `subscribe`, et pour l'historique `canHistory`, `history`, `readVersion`, qui passent par le plafond de requêtes sans toucher à la machine d'états).
- `params.js` : paramètres saisis (fonctions pures). Exports : `normalizeRepo` (adresse GitHub ou « propriétaire/nom » → `propriétaire/nom`, null si invalide), `cleanToken` (retire tous les blancs).
- `first-connection.js` : réconciliation de la première connexion : union des clés, le dépôt l'emporte au désaccord, un singleton à sa valeur par défaut ne remplace rien ; bilan et liste des valeurs locales remplacées. Exports : `reconcile`, `toPartial`.
- `upgrade.js` : mise à niveau d'un dépôt resté dans un ancien format de données : état reconstruit, migré, reprojeté, seuls les enregistrements changés sont horodatés à neuf. Export : `upgradeRemote`.
- `providers/` : `index.js` (registre et fabrique `createProvider`, interface décrite dans son en-tête, capacité facultative `history` + `readVersion`) et `github.js` (fournisseur GitHub, seul fichier de `src/` qui connaît l'API GitHub : lecture, écriture, liste des commits du fichier, lecture d'une version). Un nouveau fournisseur s'écrit dans ce dossier, s'enregistre dans `index.js` et passe la suite de contrat `tests/sync/provider-contract.mjs`.

## Ordre des dépendances

Un module n'importe que ceux qui le précèdent ; aucun cycle (`tests/repo/imports.test.mjs`).

1. `config`, `hlc` (feuilles) ;
2. `records` (feuille) ; `merge` ← `records` ;
3. `file` ← `config`, `records` ; `history` ← `config`, `records` ; `restore` ← `history`, `records` ;
4. `errors`, `codec` (feuilles) ; `providers/github` ← `config`, `errors` ; `providers/index` ← `providers/github` ;
5. `params` (feuille) ; `first-connection` ← `records` ; `upgrade` ← `merge`, `records` ;
6. `limiter` ← `config` ; `triggers` ← `config` ; `messages` (feuille) ; `cycle` ← `config`, `errors`, `file`, `history`, `merge`, `records` ; `engine` ← `config`, `cycle`, `errors`, `messages`, `triggers`.

Le noyau (`config` à `codec`, `history`, `restore`, `params`, `first-connection`, `upgrade`) n'importe ni `src/store`, ni le DOM, ni `fetch`, ni le stockage du navigateur (`tests/sync/purity.test.mjs`). `providers/` n'importe que le noyau, appelle `fetch` seulement par injection, ne touche à aucun stockage, et n'écrit jamais le jeton dans une erreur ni une sortie. Les valeurs d'un enregistrement vivant sont assainies par `sanitizeUser` (`src/store/format/sanitize.js`) côté store, jamais ici.

Le moteur (`engine`, `cycle`, `limiter`, `messages`, `triggers`) n'accède à aucun global : pas de `document`, `window`, `navigator`, `fetch`, stockage, `setTimeout` ni `Date.now` (`tests/sync/engine-purity.test.mjs`). Il est éprouvé par une simulation de trois moteurs aux horloges décalées (`tests/sync/engine-sim.mjs`, 300 graines dans `npm test`, en trois plages parallèles : `engine-sim-1/2/3.test.mjs`).
