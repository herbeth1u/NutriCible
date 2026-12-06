# src/sync/

Synchronisation entre appareils. Le noyau est fait de fonctions pures (aucun DOM, aucun store, aucun réseau, aucun stockage) : l'état utilisateur est projeté en enregistrements indépendants, chacun horodaté par une horloge hybride ; par enregistrement, le plus grand horodatage gagne, pierres tombales comprises. Le fournisseur (`providers/`) est le seul module qui parle au réseau, par un `fetch` injecté ; aucune requête n'est émise tant qu'aucun paramètre de synchronisation n'est enregistré. Le moteur et l'intégration au store arrivent dans les lots suivants.

- `config.js` : constantes (périodes, plafonds, recul, chemin et format du fichier distant). Exports : `POLL_MS`, `PUSH_DEBOUNCE_MS`, `MIN_WRITE_GAP_MS`, `MAX_REQ_PER_MIN`, `MAX_CONFLICT_RETRIES`, `BACKOFF_BASE_MS`, `BACKOFF_MAX_MS`, `RATELIMIT_MIN_WAIT_MS`, `FOCUS_THROTTLE_MS`, `REPO_CHECK_MS`, `REQUEST_TIMEOUT_MS`, `SYNC_PATH`, `SYNC_FORMAT`.
- `hlc.js` : horloge hybride, horodatages `<ms sur 13 chiffres>.<compteur hex>.<appareil>` comparables comme des chaînes. Exports : `createClock`, `parseT`, `formatT`, `newDeviceId`.
- `records.js` : projection état utilisateur ↔ enregistrements (`meal/<id>`, `food/<id>`, `edit/<id>`, `del/<id>`, `repl/<repas>/<aliment>` et les singletons `profile`, `week`, `day`, `plan`), JSON canonique, empreinte. Exports : `toRecords`, `fromRecords`, `kindOf`, `isDeletable`, `canonical`, `fingerprint`.
- `merge.js` : horodatage des changements locaux et fusion. Exports : `stamp`, `merge`, `liveValues`, `toRecordMap`.
- `file.js` : fichier distant `nutricible-sync.json` (un enregistrement par ligne) et contrôles de format. Exports : `serialize`, `parse`.
- `errors.js` : erreur typée du moteur et des fournisseurs, `kind` parmi `auth`, `notfound`, `public`, `conflict`, `ratelimit`, `network`, `server`, `format`. Exports : `SyncError`, `SYNC_ERROR_KINDS`.
- `codec.js` : transformation du texte avant l'envoi et après la lecture (identité en v1, crochet d'un futur chiffrement). Export : `identityCodec`.
- `providers/` : `index.js` (registre et fabrique `createProvider`, interface décrite dans son en-tête) et `github.js` (fournisseur GitHub, seul fichier de `src/` qui connaît l'API GitHub). Un nouveau fournisseur s'écrit dans ce dossier, s'enregistre dans `index.js` et passe la suite de contrat `tests/sync/provider-contract.mjs`.

## Ordre des dépendances

Un module n'importe que ceux qui le précèdent ; aucun cycle (`tests/repo/imports.test.mjs`).

1. `config`, `hlc` (feuilles) ;
2. `records` (feuille) ; `merge` ← `records` ;
3. `file` ← `config`, `records` ;
4. `errors`, `codec` (feuilles) ; `providers/github` ← `config`, `errors` ; `providers/index` ← `providers/github`.

Le noyau (`config` à `codec`) n'importe ni `src/store`, ni le DOM, ni `fetch`, ni le stockage du navigateur (`tests/sync/purity.test.mjs`). `providers/` n'importe que le noyau, appelle `fetch` seulement par injection, ne touche à aucun stockage, et n'écrit jamais le jeton dans une erreur ni une sortie. Les valeurs d'un enregistrement vivant sont assainies par `sanitizeUser` (`src/backup/sanitize.js`) côté store, jamais ici.
