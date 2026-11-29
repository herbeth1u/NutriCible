# Organisation du code

Règles de taille et de découpage du dépôt. Raison d'être : le connecteur GitHub renvoie un fichier **en entier** à chaque modification. Un petit fichier rend une petite correction peu coûteuse, et garde le contexte de lecture court.

**État actuel (lot 7c).** Existent : les contrôles de `tests/repo/` (plafonds de taille, cliquet, import de chaque module de `src/`, absence de cycles, chemins cités dans la documentation), les volumes de données (`data/manifest.json`, `data/meals/`, `data/foods/`, `src/data-loader.js`, `tests/data/manifest.test.mjs`), la documentation répartie par sujet dans `docs/` (index : `docs/README.md`), le planificateur découpé en 14 modules (`src/planner/`, index : `src/planner/README.md`) derrière la façade `src/planner.js`, le store découpé en 11 modules (`src/store/`, index : `src/store/README.md`) derrière la façade `src/store.js`, le calcul découpé en 9 modules (`src/calc/`, index : `src/calc/README.md`) derrière la façade `src/calc.js`, la sauvegarde découpée en 4 modules (`src/backup/`, index : `src/backup/README.md`) derrière la façade `src/backup.js`, les tests du calcul et de la sauvegarde recoupés par sujet dans `tests/calc/` (6 fichiers) et `tests/backup/` (5 fichiers et `fixtures.mjs`, constructeurs partagés), et la validation des données découpée en 9 modules (`scripts/validate/`, index : `scripts/validate/README.md`) derrière le lanceur `scripts/validate-data.mjs`, avec les tests de données recoupés dans `tests/data/` (11 fichiers de test), les styles recoupés en 7 feuilles (`src/styles/`, index : `src/styles/README.md`), l'onglet Planificateur découpé en 4 composants (`src/components/planner/`, index : `src/components/planner/README.md`), et les composants regroupés par domaine en 7 dossiers sous `src/components/` (index : `src/components/README.md`). Tout ce qui est marqué **cible** sera créé par les lots suivants ; ce n'est pas l'état d'aujourd'hui.

## Plafonds et cibles

1 Ko = 1 000 octets. Les règles valent pour tout fichier édité à la main, sauf `vendor/` et `LICENSE`. Au-dessus de la cible, le test affiche un diagnostic ; au-dessus du plafond, il échoue.

| Famille | Cible | Plafond |
|---|---|---|
| Code (`src/`, `scripts/`), données (`data/`), tests (`tests/`), autres fichiers | 12 Ko | 15 Ko |
| `README.md`, `docs/**/*.md` | 8 Ko | 12 Ko |
| `CLAUDE.md` (chargé à chaque session) | 6 Ko | 8 Ko |

## Les sept règles

1. **Plafonds de taille** (ci-dessus). Contrôlé par `tests/repo/structure.test.mjs`.
2. **Une responsabilité par fichier.** Un fichier se décrit en une phrase sans « et ». Pas de fichier `utils`, `misc` ou `helpers` fourre-tout (`tests/helpers.mjs` reste : rôle unique).
3. **Un dossier par domaine, avec un index.** Trois fichiers liés ou plus vont dans un dossier ; au-delà de trois fichiers, le dossier contient un `README.md` d'au plus 40 lignes (une ligne par fichier : rôle et exports principaux). *Cible : contrôlé à partir des lots suivants.*
4. **Des façades minces.** Voir plus bas. *Cible.*
5. **Les données se rangent par catégorie.** Voir « Volumes de données ». Contrôlé par `tests/data/manifest.test.mjs`.
6. **Les tests suivent le code** : `tests/<domaine>/<sujet>.test.mjs`, même plafond que le code.
7. **Une règle, un seul endroit dans la doc.** `CLAUDE.md` garde les invariants et un tableau « pour toucher à X, lis Y » ; le détail vit dans `docs/`. Contrôlé par `tests/repo/docs-paths.test.mjs` : un chemin cité qui n'existe pas fait échouer le test. Une PR qui crée, déplace ou supprime un fichier met à jour l'index de son dossier et la doc qui le cite.

## Nommage

- Modules : `kebab-case.js` (comme `notion-export.js`). Composants Vue : `PascalCase.js`.
- Volumes de données : `<categorie>-<n>.json`, numérotés dès le premier (`dejeuner-1.json`), pour qu'aucun fichier ne soit renommé quand le deuxième arrive.
- Tests : `<sujet>.test.mjs`, dans le dossier du domaine.

## Façades

`src/planner.js`, `src/store.js`, `src/calc.js` et `src/backup.js` sont des façades. Chacun reste en place et se réduit à des réexports depuis `./<dossier>/…` : `export * from` quand tous les exports du module sont publics, `export { … } from` (noms explicites) quand le module partage des helpers avec ses voisins, pour que les noms exportés restent exactement ceux d'avant le découpage. Les composants, le store et les tests continuent d'importer les mêmes chemins : chaque lot est indépendant. Une façade ne contient aucune logique. Les sous-modules s'importent directement entre eux, jamais via la façade, sinon un cycle apparaît (détecté par `tests/repo/imports.test.mjs`). `scripts/validate-data.mjs` est un lanceur du même genre : il exporte `validateData` et `loadData` pour les tests et appelle les contrôles de `scripts/validate/` ; il ne contient aucune règle de validation.

## Volumes de données

Un manifeste `data/manifest.json` déclare l'ordre d'assemblage et le contenu de chaque fichier ; `src/data-loader.js` (`assembleData`) assemble les volumes au chargement, aucun fichier fusionné n'est commité (pas d'étape de build). Les repas vivent dans `data/meals/`, un fichier par volume de catégorie, les aliments dans `data/foods/`, un fichier par type, avec l'enveloppe d'origine (`{ "schemaVersion": 1, "meals": [ … ] }`, un élément par ligne). Chacun de ces dossiers a un `README.md` qui cite ses fichiers.

- **L'ordre compte** : le tirage à graine parcourt les repas d'une catégorie dans l'ordre du fichier. Les volumes reprennent l'ordre existant, tranche après tranche.
- **Ajouter un repas** : lire le manifeste, ouvrir le dernier volume de la catégorie, ajouter une ligne en fin de fichier. Au-delà de 12 Ko, créer le volume suivant (`<catégorie>-<n+1>.json`), l'inscrire au manifeste et à l'index du dossier ; `tests/data/manifest.test.mjs` vérifie le tout.

## Cliquet

`tests/repo/size-baseline.json` associe chaque fichier aujourd'hui hors plafond à sa taille en octets. Le test échoue si :

- un fichier listé grossit ;
- un fichier listé repasse sous son plafond (« retire-le de la liste ») ou n'existe plus ;
- un fichier non listé dépasse son plafond.

Chaque lot retire de la liste les fichiers qu'il a découpés ; le dernier lot supprime la liste. Ne jamais ajouter un fichier à la liste pour faire passer un test : le découper.

## Découper un fichier

1. Repérer les responsabilités du fichier (sections, commentaires, familles de fonctions).
2. Isoler une responsabilité dans un nouveau module du dossier du domaine. Le code est déplacé **tel quel** : aucune modification de logique, aucun export renommé, aucune « amélioration en passant ».
3. Garder les exports : l'ancien fichier réexporte (`export * from`), donc aucun importeur ne change.
4. Donner à chaque module un en-tête de trois lignes (rôle, entrées, sorties).
5. Mettre à jour l'index du dossier ; retirer de `size-baseline.json` le fichier devenu conforme.
6. Lancer `npm run validate && npm test` : même nombre de tests verts qu'avant.

Le découpage se fait dans un commit séparé, avant toute modification fonctionnelle.

## Ajouter un module

- Une phrase sans « et » le décrit ; il a un nom en `kebab-case.js` et vit dans le dossier de son domaine.
- Il reste sous la cible de 12 Ko et porte un en-tête de trois lignes.
- Ajouter sa ligne à l'index du dossier, et son test dans `tests/<domaine>/`.
- Importer les sous-modules directement, pas une façade ; vérifier qu'aucun cycle n'apparaît.
- Aucune donnée personnelle, nulle part : voir la règle n° 1 de `CLAUDE.md`.

## Travailler avec le connecteur GitHub

- Chercher avec `search_code`, puis lire le seul fichier utile avec `get_file_contents` ; ne pas lire un dossier pour une ligne.
- Ne jamais renvoyer un fichier hors plafond : `push_files` et `create_or_update_file` exigent son contenu complet.
- Fichier hors plafond à modifier : le découper d'abord, dans un commit séparé, puis faire la modification.
- Tout passe par les outils `mcp__github__*` (`create_branch`, `push_files`, `create_pull_request`) ; le `git push` est refusé, et le connecteur ne peut pas écrire dans `.github/workflows/`.
- Le connecteur ne sait pas renommer : un fichier découpé est une suite de créations et une suppression. `git blame` repart de zéro ; le message de PR cite le fichier d'origine.
