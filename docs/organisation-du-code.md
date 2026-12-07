# Organisation du code

Règles de taille et de découpage du dépôt. Un fichier se relit **en entier** à chaque modification : petit, il est peu coûteux à corriger.

## État du dépôt

Aucun fichier édité à la main ne dépasse son plafond, et il n'existe aucune liste d'exceptions : un fichier trop gros se découpe.

- **Données** : `data/manifest.json` déclare les volumes ; `data/meals/` (un fichier par volume de catégorie) et `data/foods/` (un fichier par type) sont assemblés au chargement par `src/data-loader.js`. `config.json`, `days.json` et `internal-ingredients.json` restent entiers.
- **Code métier** : trois façades derrière lesquelles vivent les modules, chacune avec l'index de son dossier : `src/planner.js` → `src/planner/` (21 modules), `src/store.js` → `src/store/` (20), `src/calc.js` → `src/calc/` (10). Les petits modules (`day`, `week`, `prefs`, `season`, `substitute`, `swap`, `tweaks`, `notion-export`) restent à plat.
- **Validation** : `scripts/validate-data.mjs` et `scripts/validate/`. **Lanceur de `npm test`** : `scripts/run-tests.mjs`. **Durée des tests** : `scripts/slow-tests.mjs` (`npm run slow-tests`).
- **Interface** : `src/components/App.js` à la racine, un dossier par domaine dans `src/components/` (index : `src/components/README.md`), sept feuilles de style dans `src/styles/`.
- **Tests** : `tests/<domaine>/` ; les petits modules gardent un fichier de test à plat.
- **Documentation** : `docs/`, index dans `docs/README.md`.

## Plafonds et cibles

1 Ko = 1 000 octets. Les règles valent pour tout fichier édité à la main, sauf `vendor/` et `LICENSE`. Au-dessus de la cible, le test affiche un diagnostic ; au-dessus du plafond, il échoue.

| Famille | Cible | Plafond |
|---|---|---|
| Code (`src/`, `scripts/`), données (`data/`), tests (`tests/`), autres fichiers | 15 Ko | 30 Ko |
| `README.md`, `docs/**/*.md` | 15 Ko | 30 Ko |
| `CLAUDE.md` (chargé à chaque session) | 12 Ko | 20 Ko |

## Les sept règles

1. **Plafonds de taille** (ci-dessus).
2. **Une responsabilité par fichier.** Un fichier se décrit en une phrase sans « et ». Pas de fichier `utils`, `misc` ou `helpers` fourre-tout (`tests/helpers.mjs` a un rôle unique).
3. **Un dossier par domaine, avec un index.** Trois fichiers liés ou plus vont dans un dossier ; un dossier de domaine de plus de trois fichiers contient un `README.md` d'au plus 40 lignes (une ligne par fichier : rôle et exports principaux). Exemptés d'index : `src/`, `data/` (décrits par `docs/architecture.md` et `docs/modele-de-donnees.md`) et les dossiers de `tests/`.
4. **Des façades minces.** Voir plus bas.
5. **Les données se rangent par catégorie.** Voir « Volumes de données ».
6. **Les tests suivent le code** : `tests/<domaine>/<sujet>.test.mjs`, même plafond que le code.
7. **Une règle, un seul endroit dans la doc.** `CLAUDE.md` garde les invariants et un tableau « pour toucher à X, lis Y » ; le détail vit dans `docs/`. Une PR qui crée, déplace ou supprime un fichier met à jour l'index de son dossier et la doc qui le cite.

## Contrôles automatiques

Lancés par `npm test`, donc par la CI.

- `tests/repo/structure.test.mjs` : plafonds de taille (règle 1), absolus ; diagnostic au-dessus de la cible.
- `tests/repo/imports.test.mjs` : chaque module de `src/` s'importe sous Node (chemin cassé ou nom non exporté), et `src/` et `scripts/` ne forment aucun cycle d'import. Seule exception : `src/main.js` (il monte l'application dans le DOM), dont les imports relatifs sont vérifiés.
- `tests/repo/indexes.test.mjs` : un dossier de plus de trois fichiers a un `README.md` (40 lignes au plus) qui cite chacune de ses entrées, et elles seules (règle 3).
- `tests/repo/facades.test.mjs` : une façade ne contient que des réexports depuis son dossier, et aucun sous-module ne l'importe (règle 4).
- `tests/repo/docs-paths.test.mjs` : chaque chemin cité dans `CLAUDE.md`, `README.md` et `docs/` existe (règle 7).
- `tests/data/manifest.test.mjs` : manifeste et volumes de données (règle 5).

Le plafond de durée des fichiers de test (« Tests lents ») se mesure avec `npm run slow-tests`, hors `npm test`. Les règles 2 et 6 ne sont pas contrôlées par un test : elles se relisent en PR, avec la liste de contrôle du modèle de PR (`.github/pull_request_template.md`).

## Tests lents

Un fichier de test lancé seul dure **au plus 15 s** (10 s visés). Raison : `node --test` répartit les fichiers sur les cœurs, mais jamais les tests d'un même fichier ; un fichier lourd borne donc la durée de toute la suite, quel que soit le nombre de cœurs.

- **Mesurer** : `npm run slow-tests` (tous les fichiers, un par un, ≈ 5 min) ou `npm run slow-tests -- tests/planner` (un dossier ou des fichiers). Le script liste les plus lents et sort en erreur au-dessus de `--max=<secondes>` (15 par défaut, la limite de la règle).
- **Découper** les simulations sur beaucoup de graines, de profils ou de niveaux de calories actives : un fichier par plage ou par groupe (`<sujet>-1.test.mjs`, `<sujet>-2.test.mjs`…), avec un fichier d'outils commun (`<sujet>-helpers.mjs` ou `<sujet>-seeds.mjs`, jamais nommé `*.test.mjs` pour que `node --test` ne le lance pas seul). Exemples : `tests/sync/engine-sim-1…6.test.mjs`, `tests/planner/optional-slots-mandatory-1…3.test.mjs`, `tests/planner/batch-*.test.mjs`.
- **Garder la même couverture** : les plages ou groupes forment une constante partagée (`RANGES`, `MANDATORY_GROUPS`) et un test vérifie qu'elles couvrent exactement les graines ou profils d'origine, sans trou ni recouvrement. Le nombre de tests et leurs noms ne changent pas (hors ce test de couverture).
- **Une assertion sur l'ensemble** (part de chaque plat sur 500 semaines, chaque plat tiré au moins une fois) ne se découpe pas : elle reste dans un seul fichier, et on le dit en tête (`batch-i2`, `quiches-weeks`).
- **Nouveau test avec des boucles de graines** : le chronométrer avant la PR ; au-delà de 15 s, le découper dans la même PR.

## Nommage

- Modules : `kebab-case.js`. Composants Vue : `PascalCase.js`.
- Volumes de données : `<categorie>-<n>.json`, numérotés dès le premier (`dejeuner-1.json`), pour qu'aucun fichier ne soit renommé quand le deuxième arrive.
- Tests : `<sujet>.test.mjs`, dans le dossier du domaine.

## Façades

`src/planner.js`, `src/store.js` et `src/calc.js` sont des façades : elles restent en place et se réduisent à des réexports depuis `./<dossier>/…` (`export * from` quand tous les exports du module sont publics, `export { … } from` avec des noms explicites quand le module partage des helpers avec ses voisins). Les composants, le store et les tests importent donc toujours les mêmes chemins. Une façade ne contient aucune logique. Les sous-modules s'importent directement entre eux, jamais via la façade (sinon un cycle apparaît, détecté par `tests/repo/imports.test.mjs`). `scripts/validate-data.mjs` est un lanceur du même genre : il exporte `validateData` et `loadData` pour les tests et appelle les contrôles de `scripts/validate/`.

## Volumes de données

`data/manifest.json` déclare l'ordre d'assemblage et le contenu de chaque fichier ; `src/data-loader.js` (`assembleData`) assemble les volumes au chargement, aucun fichier fusionné n'est commité (pas d'étape de build). Les repas vivent dans `data/meals/`, les aliments dans `data/foods/`, avec l'enveloppe `{ "schemaVersion": 1, "meals": [ … ] }` (un élément par ligne).

- **L'ordre compte** : le tirage à graine parcourt les repas d'une catégorie dans l'ordre du fichier. Les volumes se suivent dans l'ordre de la catégorie.
- **Ajouter un repas** : lire le manifeste, ouvrir le dernier volume de la catégorie, ajouter une ligne en fin de fichier. Au-delà de 15 Ko, créer le volume suivant (`<catégorie>-<n+1>.json`), l'inscrire au manifeste et à l'index du dossier ; `tests/data/manifest.test.mjs` vérifie le tout.

## Découper un fichier

1. Repérer les responsabilités du fichier (sections, commentaires, familles de fonctions).
2. Isoler une responsabilité dans un nouveau module du dossier du domaine. Le code est déplacé **tel quel** : aucune modification de logique, aucun export renommé, aucune « amélioration en passant ».
3. Garder les exports : l'ancien fichier réexporte, donc aucun importeur ne change.
4. Donner à chaque module un en-tête de trois lignes (rôle, entrées, sorties).
5. Mettre à jour l'index du dossier et la doc qui cite le fichier.
6. Lancer `npm run validate && npm test` : même nombre de tests verts qu'avant.

## Ajouter un module

- Une phrase sans « et » le décrit ; il a un nom en `kebab-case.js` et vit dans le dossier de son domaine.
- Il reste sous la cible de 15 Ko et porte un en-tête de trois lignes.
- Ajouter sa ligne à l'index du dossier, et son test dans `tests/<domaine>/`.
- Importer les sous-modules directement, pas une façade ; vérifier qu'aucun cycle n'apparaît.
- Aucune donnée personnelle : règle n° 1 de `CLAUDE.md`.

## Travailler avec git

- Passer par `git push` (intégration GitHub native de Claude), pas par le connecteur (`push_files`) : dépôt attaché en écriture, clone `--depth 1`, branche `claude/<sujet>`, `git push -u origin claude/<sujet>`, puis PR.
- Ouvrir la PR avec l'API REST : `gh api repos/herbeth1u/NutriCible/pulls -f title=… -f head=claude/<sujet> -f base=main -F body=@fichier` (ni `create_pull_request`, erreur 400, ni `gh pr create`, GraphQL indisponible). Brouillon : `-F draft=true`.
- `git grep`, puis lire le seul fichier utile ; fichier hors plafond : le découper d'abord, en commit séparé.
- Le proxy de l'intégration refuse la suppression d'une branche distante (403) ; `.github/workflows/` peut être refusé faute du droit « workflow ».
- Découper avec `git mv` quand c'est possible (l'historique suit le fichier d'origine) ; sinon le message de PR le cite.
