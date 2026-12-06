# Synchronisation entre appareils

Les données restent dans le `localStorage` (source de vérité, l'appli fonctionne hors ligne) ; un dépôt GitHub **privé** choisi par l'utilisateur sert de point de rendez-vous. Procédure de configuration pour l'utilisateur : section « Synchronisation entre appareils » du `README.md`. Index du code et ordre des dépendances : `src/sync/README.md`.

## Couches

- **Noyau pur** (`src/sync/`, sans DOM, store, réseau ni stockage) : `hlc.js` (horloge), `records.js` (projection état ↔ enregistrements), `merge.js` (horodatage, fusion), `file.js` (fichier distant), `first-connection.js` (réconciliation), `upgrade.js` (mise à niveau du dépôt), `params.js`, `config.js`, `errors.js`, `codec.js` (identité aujourd'hui, crochet d'un futur chiffrement).
- **Moteur** (`engine.js`, `cycle.js`, `limiter.js`, `triggers.js`, `messages.js`) : états, cycles, minuteurs, plafond de requêtes. Aucun global : fournisseur, codec, horloge, port d'état, temps et page sont injectés.
- **Fournisseur** (`src/sync/providers/`) : seul module qui parle au réseau, par un `fetch` injecté. `github.js` est le seul fichier de `src/` qui contient `api.github.com`, `Authorization` et `Bearer`.
- **Intégration** (`src/store/sync.js`, `sync-connect.js`, `sync-remote.js`, `sync-test.js`) : port du moteur, observateur des neuf sources de données, verrou d'onglet, connexion, état publié dans `state.sync`.
- **Interface** (`src/components/sync/`) : indicateur de l'en-tête et dialogue « Synchronisation ».

## Fichier distant

`nutricible-sync.json` à la racine, branche par défaut, commit `sync <appareil>`. Un en-tête (`app`, `syncFormat` = `SYNC_FORMAT`, `dataFormat` = `FORMAT` de `src/store/format/migrations.js`), puis `records` : un enregistrement par ligne, clés triées, pour un historique Git lisible. Un enregistrement vivant est `{ t, v }`, une pierre tombale `{ t, x: 1 }`.

| Clé | Valeur | Suppression |
| --- | --- | --- |
| `profile`, `week`, `day`, `plan` | singleton (peut valoir `null`) | jamais de pierre tombale |
| `meal/<id>`, `food/<id>` | repas perso, aliment perso | oui |
| `edit/<id>`, `del/<id>` | modification, masquage d'un aliment du recueil | oui |
| `repl/<repas>/<aliment>` | aliment de remplacement | oui |

Les `<id>` passent par `encodeURIComponent`. `fromRecords` trie repas et aliments par id et `deletedFoods` par ordre alphabétique : l'ordre d'insertion n'est pas conservé entre appareils. Les préférences d'interface ne sont jamais synchronisées.

## Algorithme

- **Horodatage `t`** : `<ms sur 13 chiffres>.<compteur hex sur 4>.<appareil sur 8>`, comparable comme une chaîne. L'horloge hybride (`createClock`) garantit que `tick()` est strictement croissant et que toute modification faite après une lecture porte un `t` supérieur à celui lu (`recv`), même si l'horloge murale recule ou est décalée.
- **Détection** (`stamp`) : l'état est reprojeté ; une clé dont l'empreinte (JSON canonique, `cyrb53` en base 36) a changé reçoit un nouveau `t`. Une clé revenue après une pierre tombale ressuscite.
- **Fusion** (`merge`) : par enregistrement, le plus grand `t` gagne, pierres tombales comprises. Commutative, associative, idempotente. Un type de clé inconnu est conservé et jamais appliqué ; une valeur qui échoue à l'assainissement n'est pas appliquée mais reste dans le fichier.
- **Application sans écho** : les valeurs distantes sont écrites dans `state` clé de premier niveau par clé, le drapeau `applying` levé ; `meta` reçoit le `t` distant et l'empreinte de l'état obtenu : `stamp` n'y voit aucune modification.
- **Cycle** : horodater, lire (`pull` conditionnel, `304` si rien n'a changé), contrôler le format, fusionner, appliquer, puis écrire si le fusionné diffère du fichier ; sur `conflict`, reprise depuis la lecture, `MAX_CONFLICT_RETRIES` fois au plus.
- **Pierres tombales** : conservées sans purge.

## États

`state.sync.status` : `off` (aucun paramètre, aucune requête), `syncing`, `idle`, `pending` (modifications à envoyer, envoi différé de `PUSH_DEBOUNCE_MS`), `offline`, `error`, `blocked`. Une erreur porte un `kind` (`auth`, `notfound`, `public`, `conflict`, `ratelimit`, `server`, `format`, `storage`, `upgrade` ; `network` met en `offline`) et un texte de `src/sync/messages.js`. Reprise : aucune pour `auth`, `notfound`, `public`, `format` (bouton « Réessayer » ou nouveaux paramètres) ; recul exponentiel (×2, ±20 %) pour `conflict`, `server` et `network` ; `Retry-After` ou `x-ratelimit-reset` pour `ratelimit`.

Déclencheurs : démarrage, modification locale, sondage de `POLL_MS` onglet visible, focus, visibilité et retour du réseau (au plus un tous les `FOCUS_THROTTLE_MS`), départ de page (envoi immédiat, `keepalive` jusqu'à 60 000 octets). Un seul onglet synchronise (Web Locks `nutricible-sync`, sinon `state.sync.otherTab`).

## Paramètres

Constantes de `src/sync/config.js`, non configurables : `POLL_MS` 20 s, `PUSH_DEBOUNCE_MS` 1,5 s, `MIN_WRITE_GAP_MS` 1 s, `MAX_REQ_PER_MIN` 20, `REPO_CHECK_MS` 30 min, `REQUEST_TIMEOUT_MS` 15 s… L'utilisateur ne saisit que le dépôt et le jeton. Clés locales, jamais synchronisées ni exportées : `nutricible:v1:sync-conn` (`{ provider, repo, token }`), `sync` (`deviceId`, horloge, `meta`, `rev`, `dirty`, `lastSyncAt`, marqueur `connecting`) et `sync-copy` (`{ at, user }`).

## Première connexion

`connectSync` (`src/store/sync-connect.js`), dans cet ordre sûr : `check` (dépôt joignable, jeton valable, dépôt **privé**), copie de sécurité `sync-copy`, enregistrement de `sync-conn`, lecture du fichier distant, contrôles de format, horodatage de tout le local, `reconcile`, application, envoi si besoin, bilan. Aucune écriture distante ne précède la copie. Règles de `reconcile` : union des clés ; sur une même clé aux valeurs différentes, le dépôt l'emporte (la valeur locale est dans la copie) ; exception : un singleton distant à sa valeur par défaut ne remplace pas un local renseigné. Un échec avant l'application remet tout comme avant. Se reconnecter au même dépôt ne refait ni copie ni réconciliation.

## Garde-fous

- Aucune écriture si le dépôt n'est pas privé (revérifié toutes les `REPO_CHECK_MS`), si le `dataFormat` distant est plus récent (`blocked`) ou sans lecture réussie préalable.
- Le jeton n'est ni synchronisé, ni exporté, ni journalisé, ni dans une URL ou un message d'erreur : il vit seulement sous `sync-conn`.
- Un fichier distant qui n'est pas un fichier NutriCible n'est jamais écrit.

## Faire évoluer le format

Tout changement du format des données utilisateur ajoute une migration dans `src/store/format/migrations.js` (`FORMAT`, `MIGRATIONS`) : elle s'applique aux données locales et au fichier distant par le même mécanisme. Un dépôt de `dataFormat` plus ancien est migré en mémoire (`migrateInMemory`, `src/store/sync-remote.js`), reprojeté par `upgradeRemote` (seuls les enregistrements modifiés reçoivent un nouveau `t`, les pierres tombales sont gardées) et réécrit ; les appareils restés en ancien format passent en `blocked`. Tester sur un fichier distant de l'ancien format (`tests/sync/upgrade.test.mjs`). Une nouvelle structure d'enregistrements suit la même règle, avec un nouveau `SYNC_FORMAT`.

## Ajouter un fournisseur

1. Écrire `src/sync/providers/<nom>.js` selon l'interface décrite dans l'en-tête de `providers/index.js` : `check()`, `pull(rev)`, `push(texte, rev, { keepalive })`, erreurs en `SyncError`, jeton absent de toute sortie.
2. L'enregistrer dans `providers/index.js` et lui faire passer la suite de contrat `tests/sync/provider-contract.mjs`.
3. Limite actuelle : le démarrage lit déjà `provider` dans `sync-conn`, mais la saisie (`SyncDialog.js`, `params.js`) et la connexion (`sync-connect.js`, `sync-test.js`) désignent encore `github` : un second fournisseur demande de les rendre génériques.
