# Synchronisation entre appareils

Les données restent dans le `localStorage` (source de vérité, l'appli fonctionne hors ligne) ; un dépôt GitHub **privé** choisi par l'utilisateur sert de point de rendez-vous. Procédure de configuration pour l'utilisateur : section « Synchronisation entre appareils » du `README.md`. Index du code et ordre des dépendances : `src/sync/README.md`.

## Couches

- **Noyau pur** (`src/sync/`, sans DOM, store, réseau ni stockage) : `hlc.js` (horloge), `records.js` (projection état ↔ enregistrements), `merge.js` (horodatage, fusion), `file.js` (fichier distant), `first-connection.js` (réconciliation), `upgrade.js` (mise à niveau du dépôt), `history.js` (différences, libellés, message de commit), `restore.js` (catégories et restauration par clés), `params.js`, `config.js`, `errors.js`, `codec.js` (identité aujourd'hui, crochet d'un futur chiffrement).
- **Moteur** (`engine.js`, `cycle.js`, `limiter.js`, `triggers.js`, `messages.js`) : états, cycles, minuteurs, plafond de requêtes. Aucun global : fournisseur, codec, horloge, port d'état, temps et page sont injectés.
- **Fournisseur** (`src/sync/providers/`) : seul module qui parle au réseau, par un `fetch` injecté. `github.js` est le seul fichier de `src/` qui contient `api.github.com`, `Authorization` et `Bearer`.
- **Intégration** (`src/store/sync.js`, `sync-connect.js`, `sync-remote.js`, `sync-test.js`, `sync-history.js`) : port du moteur, observateur des neuf sources de données, verrou d'onglet, connexion, état publié dans `state.sync`, lecture de l'historique et restauration.
- **Interface** (`src/components/sync/`) : indicateur de l'en-tête et dialogue « Synchronisation ».

## Fichier distant

`nutricible-sync.json` à la racine, branche par défaut ; chaque envoi est un commit dont le message décrit les changements (voir « Message de commit » plus bas ; repli `sync <appareil>` pour un envoi sans message). Un en-tête (`app`, `syncFormat` = `SYNC_FORMAT`, `dataFormat` = `FORMAT` de `src/store/format/migrations.js`), puis `records` : un enregistrement par ligne, clés triées, pour un historique Git lisible. Un enregistrement vivant est `{ t, v }`, une pierre tombale `{ t, x: 1 }`.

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

## Historique et restauration

Chaque cycle qui écrit est un commit du fichier distant : l'historique Git est l'historique des données. Deux modules purs (`history.js`, `restore.js`) lisent et décrivent ces versions ; ils n'écrivent rien. Une **version** est le contenu de `nutricible-sync.json` tel qu'un commit l'a écrit, identifiée par le sha complet du commit (40 caractères hexadécimaux).

**Message de commit.** Trois blocs séparés par une ligne vide : le sujet, une puce par changement, la ligne `Appareil : <id>` (ajoutée par le fournisseur, absente s'il n'a pas de label). Le moteur le calcule à chaque envoi, juste avant l'écriture, uniquement à partir du fichier lu (migré en mémoire pour une mise à niveau) et du fichier à écrire : aucune requête de plus. Sur conflit, la boucle relit le fichier et recalcule le message. Il est passé à `provider.push(texte, rev, { message })` ; un fournisseur le nettoie (blancs des bords retirés, 4 000 caractères au plus) et, sans message ou avec un message vide, garde `sync <label>` (`sync` sans label).

```
Planificateur : nouvelle semaine générée (+1)

- Planificateur : nouvelle semaine générée
- Repas perso ajouté : Mon repas test

Appareil : k3f9a0bz
```

- Sujet : premier envoi (aucune clé vivante dans le fichier lu) → `Premier envoi des données`, sans puce ; aucun changement → `Synchronisation` ; migration du dépôt → `Migration du dépôt vers le format <n>`, sans puce ; un changement → son texte ; N ≥ 2 → texte du premier suivi de ` (+<N−1>)`. Au plus `SUBJECT_MAX` (72) caractères : au-delà, 71 caractères puis `…`.
- Corps : au plus `MESSAGE_MAX_LINES` (20) puces ; au-delà, les 19 premières puis `… et <k> autres changements`.
- Un message ancien `sync <appareil>` (écrit avant l'historique) reste lisible : sujet `Synchronisation (ancienne version)`, aucune puce, appareil = les 8 caractères. Un message vide est lu de la même façon.
- Les libellés ne contiennent aucune valeur de profil, de calories ou de mesure : seulement des libellés fixes, des noms de repas et d'aliments perso (une ligne, 60 caractères au plus puis `…`) et des pourcentages d'ajustement.

**Libellés des changements** (un par clé ; `<verbe>` = `ajouté`, `modifié` ou `supprimé`).

| Clé | Libellé |
| --- | --- |
| `plan` (null → valeur / valeur → null) | `Planificateur : semaine générée` / `Planificateur : semaine supprimée` |
| `plan`, tirage `seed` différent | `Planificateur : nouvelle semaine générée` (les autres différences ne sont pas listées) |
| `plan.days` | une ligne par jour touché, `Planificateur : ` suivi de la première différence du jour (table suivante) |
| `plan.adjust`, `plan.month` | `Planificateur : ajustement de la semaine <±n %>`, `Planificateur : mois de référence modifié` |
| autre différence du planning | `Planificateur : planning modifié` |
| `week`, `day`, `profile` | `Semaine type modifiée`, `« Ma journée » modifiée`, `Profil modifié` |
| `meal/<id>`, `food/<id>` | `Repas perso <verbe> : <nom>`, `Aliment perso <verbe> : <nom>` |
| `edit/<id>` | `Aliment du recueil modifié (<id>)` ; supprimé : `Modification d'aliment du recueil annulée (<id>)` |
| `del/<id>` | `Aliment du recueil masqué (<id>)` ; supprimé : `Aliment du recueil rétabli (<id>)` |
| `repl/<repas>/<aliment>` | `Remplacement d'aliment <verbe> (<repas>)` |

Un jour du planning produit au plus une ligne, la première différence dans cet ordre : calories actives (`calories actives du <jour> modifiées`), cheat meal (`cheat meal du <jour> ajouté` ou `retiré`), tirage du jour (`<jour> régénéré`), repas retirés (`repas retiré le <jour>` si la liste grandit, `repas rétabli le <jour>` sinon), repas (`repas remplacé le <jour>`), retouches (`retouche de quantités le <jour>`), ajustement (`ajustement du <jour> <±n %>`). `<jour>` est le label du jour en minuscules ; `<±n %>` s'écrit `+12 %` ou `−8 %` (arrondi à l'entier, signe moins U+2212 ; 1,004 donne `+0 %`) ; `<nom>` est le `name` de la valeur (celui de la version précédente pour une suppression), ou l'identifiant décodé s'il est vide. Une clé d'un type inconnu de cette version n'est pas décrite.

**Catégories de restauration.** Un ensemble de clés restauré d'un bloc : `plan` (Planning de la semaine : `plan`), `week` (Semaine type : `week`), `day` (« Ma journée » : `day`), `profile` (Profil : `profile`), `meals` (Repas perso : `meal/*`), `foods` (Aliments perso : `food/*`), `recueil` (Modifications du recueil : `edit/*`, `del/*`, `repl/*`). Une clé d'un type inconnu n'appartient à aucune catégorie et n'est jamais restaurée. Restaurer une catégorie ne modifie aucune clé des autres.

**Règle de restauration d'une clé.** Singleton (`plan`, `week`, `day`, `profile`) : valeur de la version si la clé y est vivante (même `null`), sinon inchangé. Clé à suppression : vivante dans la version → écrite ; absente ou pierre tombale dans la version → supprimée de l'état courant si elle y existe. `diffCategories` calcule l'aperçu avec le même code que `restoreKeys` : ce qu'il annonce est ce que la restauration fait.

**Lecture de l'historique.** Le fournisseur GitHub liste les commits qui ont touché `nutricible-sync.json` (`history({ page, perPage })`, `HISTORY_PAGE_SIZE` = 50 par défaut, 100 au plus : une requête par page) et relit le fichier tel qu'un commit l'a écrit (`readVersion(id)`, `?ref=<sha>`, une requête ; au-delà de 1 Mo le contenu est relu brut). Une entrée est `{ id, at, message }` : sha du commit, date en millisecondes, message brut ; `hasMore` est vrai tant que la page est pleine. Un dépôt vide (409) donne une liste vide. `page` et `perPage` sont des entiers valides et `id` un sha de 40 caractères hexadécimaux en minuscules, contrôlés avant toute requête (`TypeError` sinon : aucun texte venu de l'extérieur n'entre dans une URL). Un fournisseur sans ces deux méthodes n'a pas d'historique : le reste de la synchronisation fonctionne et le moteur l'annonce par `canHistory`.

Le moteur expose `canHistory`, `history(page)` et `readVersion(id)`. Chaque appel réserve un créneau de lecture du même limiteur que les cycles : cycles et lectures d'historique restent sous `MAX_REQ_PER_MIN` (20) par minute glissante, quitte à attendre. Ils ne changent ni la machine d'états ni `state.sync`.

Le store (`src/store/sync-history.js`) en tire quatre fonctions, qui renvoient `{ ok: true, … }` ou `{ ok: false, kind, message }` : `historyAvailable()` (`off` sans synchronisation, `otherTab` si un autre onglet détient le verrou, `unsupported` sans capacité d'historique) ; `loadHistory({ page })` ; `previewVersion(id)`, qui calcule pour chaque catégorie ce que changerait sa restauration ; `restoreVersion(id, categoryIds)`. L'historique n'est donc lisible que dans l'onglet qui synchronise. Une version lue est migrée en mémoire si son `dataFormat` est plus ancien (la version n'est jamais réécrite) ; les trois dernières versions lues sont gardées en mémoire (jamais écrites ni synchronisées) pour qu'un aperçu suivi d'une restauration ne relise pas le fichier. Les échecs reprennent les textes de `src/sync/messages.js` (`auth`, `notfound`, `network`, `ratelimit`, `server`, `format`), jamais le jeton ni l'URL, plus `blocked` (version écrite par une version plus récente de NutriCible : l'appli la refuse et ne change rien), `invalid` (identifiant de version, de page ou de catégorie invalide) et, quand l'historique n'est pas disponible ici, `off`, `otherTab` ou `unsupported` (les raisons de `historyAvailable`, avec leur texte).

**Restauration.** `restoreVersion` est une modification locale ordinaire : les champs touchés (ceux dont une clé change, pas ceux dont seul l'ordre diffère) sont écrits par `createPort().apply(…, { notify: true })`, donc horodatés par cet appareil comme n'importe quelle modification, et envoyés par le cycle normal, un commit de plus. Elle n'appelle jamais le fournisseur pour écrire, n'écrit jamais `meta` ni les horodatages de la version, et ne fait aucun retour en arrière dans git (aucun reset, aucun envoi forcé) : l'état restauré gagne la fusion parce qu'il est plus récent. Restaurer une catégorie à suppression (`meals`, `foods`, `recueil`) remet ses clés dans l'état de la version : un repas supprimé depuis ressuscite, un repas créé depuis disparaît ; restaurer le planning ne touche pas aux repas. Sans différence avec l'état courant, rien n'est écrit : `{ ok: true, restored: [], changed: 0 }` et un message « Rien à restaurer ». Une restauration du planning garde l'ancien dans « Annuler » (un niveau, en mémoire).

**Écran « Historique ».** Dialogue `history` (`src/components/sync/HistoryDialog.js` pour la liste, `HistoryVersion.js` pour une version, `history-labels.js` pour les textes). Il s'ouvre depuis le dialogue Synchronisation (bouton « Historique… », quand un dépôt est réglé ; empilé : la fermeture revient à Synchronisation, rien n'est coché) et depuis le Planificateur (bouton « Historique » après « Annuler », visible même sans synchronisation réglée : le dialogue l'explique alors ; la catégorie « Planning de la semaine » est cochée d'office si elle diffère). Les deux boutons sont absents quand le fournisseur n'a pas la capacité d'historique.

- **Liste** : une ligne par version, de la plus récente à la plus ancienne, sans regroupement : date et heure locales, sujet du message, « cet appareil » ou « autre appareil » (comparaison de la ligne `Appareil` à `state.sync.deviceId`, rien pour un message ancien), trois puces au plus puis « + N autres ». Une ligne est l'état des données juste après sa modification : pour retrouver l'état d'avant une action, on ouvre la ligne qui la précède. 50 lignes par page, puis « Voir plus » (une requête, page ajoutée dessous sans doublon).
- **États** : chargement, échec (message du store et « Réessayer »), liste vide, sans synchronisation (le dialogue renvoie vers Synchronisation), autre onglet qui synchronise, fournisseur sans historique. Les annonces passent par des régions `role="status"` (les échecs par `role="alert"`).
- **Panneau d'une version** : une case par catégorie (dans l'ordre de `CATEGORIES`) avec le nombre de différences et leurs libellés (repli après cinq lignes) ; une catégorie identique est désactivée. « Restaurer la sélection (k) » appelle `restoreVersion` : succès → le dialogue se ferme (le toast vient du store), échec → message dans le panneau, cases conservées. Une version écrite par un format plus récent n'a pas de case. Pas de seconde confirmation : l'état écrasé reste dans l'historique, et « Annuler » du Planificateur annule une restauration du planning.
- **Accessibilité** : Échap ferme le dialogue (ou revient à Synchronisation), le focus est piégé, le focus initial est sur « Fermer » tant qu'il n'y a pas de liste puis sur la première ligne ; chaque bouton de ligne porte un `aria-label` complet avec la date. Sous 640 px, les lignes passent en une colonne.

## Garde-fous

- Aucune écriture si le dépôt n'est pas privé (revérifié toutes les `REPO_CHECK_MS`), si le `dataFormat` distant est plus récent (`blocked`) ou sans lecture réussie préalable.
- Le jeton n'est ni synchronisé, ni exporté, ni journalisé, ni dans une URL ou un message d'erreur : il vit seulement sous `sync-conn`.
- Un fichier distant qui n'est pas un fichier NutriCible n'est jamais écrit.

## Faire évoluer le format

Tout changement du format des données utilisateur ajoute une migration dans `src/store/format/migrations.js` (`FORMAT`, `MIGRATIONS`) : elle s'applique aux données locales et au fichier distant par le même mécanisme. Un dépôt de `dataFormat` plus ancien est migré en mémoire (`migrateInMemory`, `src/store/sync-remote.js`), reprojeté par `upgradeRemote` (seuls les enregistrements modifiés reçoivent un nouveau `t`, les pierres tombales sont gardées) et réécrit ; les appareils restés en ancien format passent en `blocked`. Tester sur un fichier distant de l'ancien format (`tests/sync/upgrade.test.mjs`). Une nouvelle structure d'enregistrements suit la même règle, avec un nouveau `SYNC_FORMAT`.

## Ajouter un fournisseur

1. Écrire `src/sync/providers/<nom>.js` selon l'interface décrite dans l'en-tête de `providers/index.js` : `check()`, `pull(rev)`, `push(texte, rev, { keepalive, message })`, erreurs en `SyncError`, jeton absent de toute sortie.
2. L'enregistrer dans `providers/index.js` et lui faire passer la suite de contrat `tests/sync/provider-contract.mjs`.
3. Facultatif : implémenter `history` et `readVersion` (les deux ensemble) et passer les cas facultatifs de la suite de contrat (ceux dont le titre commence par « historique »). Sans eux, l'application reste entièrement utilisable : seuls les boutons « Historique » manquent.
4. Limite actuelle : le démarrage lit déjà `provider` dans `sync-conn`, mais la saisie (`SyncDialog.js`, `params.js`) et la connexion (`sync-connect.js`, `sync-test.js`) désignent encore `github` : un second fournisseur demande de les rendre génériques.
