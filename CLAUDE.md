# CLAUDE.md — consignes pour les futures éditions de NutriCible

NutriCible est une application web **statique, sans build**, hébergée sur GitHub Pages : https://herbeth1u.github.io/NutriCible/. Elle sert un **recueil de repas pour le maintien du poids** (repas à combiner librement), avec une semaine type (calories actives et cheat meal par jour), budgets et cibles calculés depuis un profil saisi dans l'interface, et export CSV pour Notion. L'interface est **en français**.

## Règle n° 1 : aucune donnée personnelle dans le dépôt

Le dépôt est public. Ne jamais écrire, nulle part (code, `data/`, `config.json`, README, ce fichier, tests, commentaires, messages de commit, fichiers d'exemple) : identité, mesures corporelles (sexe, âge, taille, poids, fourchette de poids), valeurs physiologiques ou de dépense qui en découlent (métabolisme de base, dépense hors entraînement, calories actives de référence, cibles chiffrées). Ces valeurs sont des **paramètres saisis dans « Mon profil »**, enregistrés uniquement dans le `localStorage` du navigateur, **vides par défaut**. Le projet ne contient que du générique : formule de Mifflin-St Jeor, facteur 1,2, coefficients en g/kg, seuils numériques. Les tests utilisent **exclusivement des profils fictifs** (`tests/helpers.mjs`). `scripts/validate-data.mjs` échoue si un champ de profil apparaît dans `data/`. Les sauvegardes JSON (qui contiennent le profil) sont exclues par `.gitignore` : ne jamais les committer.

## Invariants à ne jamais casser

1. **Une seule fonction de calcul** : `resolveMeal` dans `src/calc/meal.js` (réexporté par `src/calc.js`) sert aux repas du recueil et aux repas perso. Ne jamais dupliquer de logique de calcul ailleurs (composants, export…).
2. **Aucun total stocké** (hors bloc cheat meal, dont les macros estimées sont saisies). Macros, kcal, densité, tags, filtres, tris, totaux de « Ma journée », budgets, cibles et export sont **toujours dérivés à la volée** depuis la table des aliments, les compositions et le profil. Modifier un aliment ou le profil met tout à jour sans rechargement.
3. **Ingrédients internes invisibles** (`data/internal-ingredients.json`, identifiants préfixés `i-`) : jamais dans l'onglet Aliments, le sélecteur d'aliments, les filtres ni « Aliments principaux ». Ils n'apparaissent que dans la liste d'ingrédients des repas-recettes et servent au calcul des aliments composés.
4. **Export Notion stable** (`src/notion-export.js`) : noms et ordre des colonnes, valeurs de catégories, tags et densités strictement identiques d'un export à l'autre (sinon « Merge with CSV » crée des doublons). Le nom d'un repas est la clé stable ; aucun nom d'aliment, de catégorie ni de tag ne contient de virgule (colonnes à choix multiples).
5. **Pas de donnée personnelle** (règle n° 1).
6. **Clés de stockage préfixées `nutricible:v1:`** (domaine GitHub Pages partagé). Tout accès au stockage est protégé par try/catch ; l'appli reste utilisable en mémoire.
7. **Chemins relatifs uniquement** (le site vit sous `/NutriCible/`) : jamais de chemin absolu commençant par `/`.
8. **Vue ne s'importe que via `src/vue.js`**. Pas d'étape de build, pas d'autre dépendance d'exécution ; une dépendance supplémentaire se vendorise dans `vendor/`.
9. **Un jour = des calories actives et une case cheat meal** (total Garmin, marche comprise), jamais une classe de jours. Le Planificateur décide sur les seuils numériques de `planner.activity` et sur les apports des repas.
10. **Données rétrocompatibles** : toute évolution du format des données utilisateur passe par une migration dans `src/store/format/migrations.js` (`FORMAT`, `MIGRATIONS`).
11. **Un seul formateur pour les kcal et les macros** (`fmtInt` dans `src/calc/format.js`, alias `fmtKcal` et `fmtG`) : affichage arrondi à l'unité, sans décimale, identique partout (écarts signés : `fmtSigned`). Toute comparaison à un seuil (densité, tags, filtres) porte sur la valeur affichée (`roundDisplay`). Pas d'arrondi à 5 ou à 10 kcal, pas de `Math.round` ni de `toFixed` direct sur des kcal ou des macros dans `src/`.
12. **Le budget d'un jour vient de `balanceWeek`** (`src/calc/balance.js`), jamais d'une valeur fixe par jour, jamais stocké (`docs/budget-de-la-semaine.md`).
13. **Somme des budgets = somme des dépenses + surplus non remboursé**, ce surplus toujours affiché ; garde : `tests/calc/balance-properties.test.mjs`.

## Règles de taille

Plafonds (1 Ko = 1 000 octets), contrôlés par `npm test` (`tests/repo/structure.test.mjs`) :

- code (`src/`, `scripts/`), données (`data/`), tests (`tests/`) : 30 Ko au plus (12 Ko visés) ;
- `README.md` et `docs/` : 30 Ko au plus (8 Ko visés) ;
- ce fichier : 8 Ko au plus (6 Ko visés). Ajouter un invariant demande d'en condenser un autre ; le détail va dans `docs/`.

Un fichier trop gros se découpe par responsabilité, jamais en l'allongeant : voir `docs/organisation-du-code.md`.

## Commandes

```
npm run validate && npm test    # avant toute pull request
python -m http.server 8000      # interface en local (les modules ES refusent file://)
```

## Méthode de travail avec git (intégration GitHub native de Claude)

- Toujours `git push`, jamais le connecteur (`push_files`) : attacher le dépôt en écriture, cloner (`--depth 1`), travailler sur une branche `claude/<sujet>`, committer, `git push -u origin claude/<sujet>`, puis ouvrir la PR. L'utilisateur autorise ce push d'office dès qu'il demande de travailler sur NutriCible.
- Ouvrir la PR en REST : `gh api repos/herbeth1u/NutriCible/pulls -f title=… -f head=claude/<sujet> -f base=main -F body=@fichier` (corps écrit dans un fichier, sur le modèle de `.github/pull_request_template.md`). Ni `create_pull_request` du connecteur (erreur 400), ni `gh pr create` (GraphQL indisponible).
- Le proxy refuse la suppression d'une branche distante (403) : ne pas pousser de branche jetable inutile.
- Chercher avec `git grep`, lire le seul fichier utile ; fichier hors plafond : le découper d'abord, dans un commit séparé.

## Pour toucher à… lis…

| Pour… | Lire | Puis ouvrir |
| --- | --- | --- |
| Ajouter ou modifier un repas, un aliment | `docs/procedures.md` | le dernier volume de la catégorie dans `data/meals/`, ou `data/foods/` |
| Changer le tirage ou une règle du planificateur | `docs/planificateur/` (le fichier du sujet) | `src/planner/README.md`, puis le module |
| Toucher à une action de l'interface | `docs/store.md` | `src/store/README.md`, puis le module |
| Changer le format d'une sauvegarde | `docs/sauvegarde.md` | `src/store/format/migrations.js` |
| Modifier un calcul de macros | `docs/architecture.md` | `src/calc/README.md`, puis le module |
| « Ma journée », semaine type | `docs/jour-et-semaine.md` | `src/day.js`, `src/week.js` |
| Budget d'un jour, surplus, bonus, cheat meal | `docs/budget-de-la-semaine.md` | `src/calc/README.md`, puis `src/calc/balance.js` |
| Comprendre une donnée | `docs/modele-de-donnees.md` | `data/` |
| Vérifier à la main avant une PR | `docs/verifications.md` | |
| Ajouter un fichier ou en découper un | `docs/organisation-du-code.md` | `tests/repo/structure.test.mjs` |
| Expliquer l'appli à un utilisateur | `docs/utilisation/` | |

Index complet : `docs/README.md`.

## Conventions

- Interface, données et messages de commit **en français**, messages clairs (`feat(ui): …`, `fix(calc): …`, `data: …`).
- **Petits changements ciblés** plutôt que de tout réécrire ; garder le format de données rétrocompatible.
- Workflows dans `.github/workflows/` : `ci.yml` (validation et tests à chaque push et pull request), `vendor-vue.yml` (vendorisation de Vue) ; le push peut être refusé faute du droit « workflow » : les modifier à la main.
- Une PR par sujet, fusionnée par l'utilisateur, en français ; réorganisation : `chore(structure): …`, `test(repo): …`, `docs: …`.
