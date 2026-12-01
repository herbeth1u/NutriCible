# Organisation du code

Règles de taille et de découpage du dépôt. Raison d'être : un fichier se relit **en entier** à chaque modification ; un petit fichier rend une correction peu coûteuse et garde le contexte court.

## État du dépôt

Aucun fichier édité à la main ne dépasse son plafond, et il n'existe aucune liste d'exceptions : un fichier trop gros se découpe.

- **Données** : `data/manifest.json` déclare les volumes ; `data/meals/` (un fichier par volume de catégorie) et `data/foods/` (un fichier par type) sont assemblés au chargement par `src/data-loader.js`. `config.json`, `days.json` et `internal-ingredients.json` restent entiers.
- **Code métier** : quatre façades derrière lesquelles vivent les modules, chacune avec l'index de son dossier : `src/planner.js` → `src/planner/` (18 modules), `src/store.js` → `src/store/` (11), `src/calc.js` → `src/calc/` (10), `src/backup.js` → `src/backup/` (4). Les petits modules (`day`, `week`, `prefs`, `season`, `substitute`, `swap`, `tweaks`, `notion-export`) restent à plat.
- **Validation** : lanceur `scripts/validate-data.mjs`, contrôles dans `scripts/validate/`.
- **Interface** : `src/components/App.js` à la racine, un dossier par domaine dans `src/components/` (index : `src/components/README.md`), sept feuilles de style dans `src/styles/`.
- **Tests** : `tests/<domaine>/` ; les petits modules gardent un fichier de test à plat.
- **Documentation** : `docs/`, index dans `docs/README.md`.

## Plafonds et cibles

1 Ko = 1 000 octets. Les règles valent pour tout fichier édité à la main, sauf `vendor/` et `LICENSE`. Au-dessus de la cible, le test affiche un diagnostic ; au-dessus du plafond, il échoue.

| Famille | Cible | Plafond |
|---|---|---|
| Code (`src/`, `scripts/`), données (`data/`), tests (`tests/`), autres fichiers | 12 Ko | 30 Ko |
| `README.md`, `docs/**/*.md` | 8 Ko | 30 Ko |
| `CLAUDE.md` (chargé à chaque session) | 6 Ko | 8 Ko |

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

Les règles 2 et 6 ne sont pas contrôlées par un test : elles se relisent en PR, avec la liste de contrôle du modèle de PR (`.github/pull_request_template.md`).

## Nommage

- Modules : `kebab-case.js`. Composants Vue : `PascalCase.js`.
- Volumes de données : `<categorie>-<n>.json`, numérotés dès le premier (`dejeuner-1.json`), pour qu'aucun fichier ne soit renommé quand le deuxième arrive.
- Tests : `<sujet>.test.mjs`, dans le dossier du domaine.

## Façades

`src/planner.js`, `src/store.js`, `src/calc.js` et `src/backup.js` sont des façades : elles restent en place et se réduisent à des réexports depuis `./<dossier>/…` (`export * from` quand tous les exports du module sont publics, `export { … } from` avec des noms explicites quand le module partage des helpers avec ses voisins). Les composants, le store et les tests importent donc toujours les mêmes chemins. Une façade ne contient aucune logique. Les sous-modules s'importent directement entre eux, jamais via la façade (sinon un cycle apparaît, détecté par `tests/repo/imports.test.mjs`). `scripts/validate-data.mjs` est un lanceur du même genre : il exporte `validateData` et `loadData` pour les tests et appelle les contrôles de `scripts/validate/`.

## Volumes de données

`data/manifest.json` déclare l'ordre d'assemblage et le contenu de chaque fichier ; `src/data-loader.js` (`assembleData`) assemble les volumes au chargement, aucun fichier fusionné n'est commité (pas d'étape de build). Les repas vivent dans `data/meals/`, les aliments dans `data/foods/`, avec l'enveloppe `{ "schemaVersion": 1, "meals": [ … ] }` (un élément par ligne).

- **L'ordre compte** : le tirage à graine parcourt les repas d'une catégorie dans l'ordre du fichier. Les volumes se suivent dans l'ordre de la catégorie.
- **Ajouter un repas** : lire le manifeste, ouvrir le dernier volume de la catégorie, ajouter une ligne en fin de fichier. Au-delà de 12 Ko, créer le volume suivant (`<catégorie>-<n+1>.json`), l'inscrire au manifeste et à l'index du dossier ; `tests/data/manifest.test.mjs` vérifie le tout.

## Découper un fichier

1. Repérer les responsabilités du fichier (sections, commentaires, familles de fonctions).
2. Isoler une responsabilité dans un nouveau module du dossier du domaine. Le code est déplacé **tel quel** : aucune modification de logique, aucun export renommé, aucune « amélioration en passant ».
3. Garder les exports : l'ancien fichier réexporte, donc aucun importeur ne change.
4. Donner à chaque module un en-tête de trois lignes (rôle, entrées, sorties).
5. Mettre à jour l'index du dossier et la doc qui cite le fichier.
6. Lancer `npm run validate && npm test` : même nombre de tests verts qu'avant.

## Ajouter un module

- Une phrase sans « et » le décrit ; il a un nom en `kebab-case.js` et vit dans le dossier de son domaine.
- Il reste sous la cible de 12 Ko et porte un en-tête de trois lignes.
- Ajouter sa ligne à l'index du dossier, et son test dans `tests/<domaine>/`.
- Importer les sous-modules directement, pas une façade ; vérifier qu'aucun cycle n'apparaît.
- Aucune donnée personnelle : règle n° 1 de `CLAUDE.md`.

## Travailler avec git

- Passer par `git push` (intégration GitHub native de Claude), pas par le connecteur (`push_files`, `create_or_update_file`) : dépôt attaché en écriture, clone `--depth 1`, branche `claude/<sujet>`, `git push -u origin claude/<sujet>`, puis PR.
- Ouvrir la PR avec l'API REST : `gh api repos/herbeth1u/NutriCible/pulls -f title=… -f head=claude/<sujet> -f base=main -F body=@fichier`. `create_pull_request` du connecteur échoue (erreur 400, en-tête manquant) et `gh pr create` aussi (GraphQL indisponible dans les sessions Claude). Un `--draft` s'obtient avec `-F draft=true`.
- Chercher avec `git grep`, puis lire le seul fichier utile.
- Fichier hors plafond à modifier : le découper d'abord, dans un commit séparé, puis faire la modification.
- Le proxy de l'intégration refuse la suppression d'une branche distante (403) ; `.github/workflows/` peut être refusé faute du droit « workflow ».
- Découper un fichier avec `git mv` quand c'est possible : l'historique (`git blame`) suit le fichier d'origine ; sinon le message de PR le cite.
