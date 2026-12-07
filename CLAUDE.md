# CLAUDE.md — consignes pour les futures éditions de NutriCible

NutriCible est une application web **statique, sans build**, hébergée sur GitHub Pages : https://herbeth1u.github.io/NutriCible/. Elle sert un **recueil de repas pour le maintien du poids** (repas à combiner librement), avec semaine type, budgets et cibles calculés depuis un profil saisi dans l'interface, synchronisation entre appareils et export CSV pour Notion. Interface **en français**.

## Règle n° 1 : aucune donnée personnelle dans le dépôt

Le dépôt est public. Ne jamais écrire, nulle part (code, `data/`, README, ce fichier, tests, commentaires, messages de commit, exemples) : identité, mesures corporelles (sexe, âge, taille, poids, fourchette de poids), valeurs physiologiques ou de dépense qui en découlent (métabolisme de base, dépense hors entraînement, calories actives de référence, cibles chiffrées). Ces valeurs sont des **paramètres saisis dans « Mon profil »**, enregistrés uniquement dans le `localStorage` du navigateur, **vides par défaut**. Le projet ne contient que du générique (formule de Mifflin-St Jeor, facteur 1,2, coefficients en g/kg, seuils). Les tests n'utilisent que des **profils fictifs** (`tests/helpers.mjs`). `scripts/validate-data.mjs` échoue si un champ de profil est dans `data/`. Jamais de jeton de synchronisation ni de copie des données (elles contiennent le profil) dans un commit.

## Invariants à ne jamais casser

1. **Une seule fonction de calcul** : `resolveMeal` dans `src/calc/meal.js` (réexporté par `src/calc.js`) sert aux repas du recueil et aux repas perso. Aucune logique de calcul dupliquée ailleurs (composants, export…).
2. **Aucun total stocké** (hors bloc cheat meal, aux macros estimées saisies). Macros, kcal, densité, tags, filtres, tris, totaux de « Ma journée », budgets, cibles et export sont **toujours dérivés à la volée** (aliments, compositions, profil).
3. **Ingrédients internes invisibles** (`data/internal-ingredients.json`, identifiants préfixés `i-`) : jamais dans l'onglet Aliments, le sélecteur d'aliments, les filtres ni « Aliments principaux ». Ils n'apparaissent que dans la liste d'ingrédients des repas-recettes.
4. **Export Notion stable** (`src/notion-export.js`) : colonnes (noms, ordre), catégories, tags et densités strictement identiques d'un export à l'autre (sinon « Merge with CSV » crée des doublons). Le nom d'un repas est la clé stable ; aucune virgule dans un nom d'aliment, de catégorie ou de tag.
5. **Pas de donnée personnelle** (règle n° 1).
6. **Clés de stockage préfixées `nutricible:v1:`** (domaine GitHub Pages partagé). Tout accès au stockage est sous try/catch ; l'appli reste utilisable en mémoire.
7. **Chemins relatifs uniquement** (site sous `/NutriCible/`) : jamais de chemin absolu en `/`.
8. **Vue ne s'importe que via `src/vue.js`**. Ni build ni autre dépendance d'exécution ; toute dépendance se vendorise dans `vendor/`.
9. **Un jour = des calories actives et une case cheat meal** (total Garmin, marche comprise), jamais une classe de jours. Le Planificateur décide sur les seuils de `planner.activity` et sur les apports des repas.
10. **Données rétrocompatibles** : tout changement de format des données utilisateur ajoute une migration dans `src/store/format/migrations.js` (`FORMAT`, `MIGRATIONS`), appliquée aux données locales **et** au fichier distant de synchronisation (`docs/procedures.md`).
11. **Un seul formateur pour les kcal et les macros** (`fmtInt` dans `src/calc/format.js`, alias `fmtKcal` et `fmtG`) : arrondi à l'unité, sans décimale, identique partout (écarts signés : `fmtSigned`). Toute comparaison à un seuil (densité, tags, filtres) porte sur la valeur affichée (`roundDisplay`). Ni arrondi à 5 ou 10 kcal, ni `Math.round` ou `toFixed` direct sur des kcal ou macros dans `src/`.
12. **Le budget d'un jour vient de `balanceWeek`** (`src/calc/balance.js`), jamais d'une valeur fixe par jour, jamais stocké (`docs/budget-de-la-semaine.md`).
13. **Somme des budgets = somme des dépenses + surplus non remboursé**, surplus toujours affiché ; garde : `tests/calc/balance-properties.test.mjs`.
14. **Synchronisation** (`docs/synchronisation.md`) : `api.github.com`, `Authorization` et `Bearer` seulement dans `src/sync/providers/github.js` ; le jeton n'est jamais synchronisé, exporté, journalisé ni placé dans une URL ; aucune écriture distante si le dépôt n'est pas privé, si le `dataFormat` distant est plus récent ou sans lecture préalable ; au plus `MAX_REQ_PER_MIN` requêtes par minute, lectures de l'historique comprises : l'historique et la restauration passent par le fournisseur et par le limiteur du moteur, et un sha n'entre dans une URL qu'après validation (40 caractères hexadécimaux).
15. **Tout aliment ajouté s'accompagne d'au moins trois repas, dont un multi-aliments** ; sinon `tests/data/coverage.test.mjs` échoue (`docs/procedures.md`).
16. **Historique** : une restauration est une modification locale ordinaire (jamais de reset ni de force push, aucun appel à `push` hors cycle de synchronisation) ; les messages de commit ne contiennent aucune valeur de profil ni mesure chiffrée ; tout écrasement d'un planning existant depuis l'interface passe par la confirmation (`src/store/plan-confirm.js`).

## Règles de taille

Plafonds (1 Ko = 1 000 octets), contrôlés par `npm test` (`tests/repo/structure.test.mjs`) :

- code (`src/`, `scripts/`), données (`data/`), tests (`tests/`) : 30 Ko au plus (15 Ko visés) ;
- `README.md` et `docs/` : 30 Ko au plus (15 Ko visés) ;
- ce fichier : 20 Ko au plus (12 Ko visés). Le détail va dans `docs/`.

Un fichier trop gros se découpe par responsabilité (`docs/organisation-du-code.md`).

## Commandes

```
npm run validate                # pendant le travail (0,2 s), après chaque étape
node --test tests/<dossier>/<fichier>.test.mjs   # tests ciblés sur ce qu'on touche
npm run slow-tests -- <fichier> # durée d'un fichier de test (max 15 s)
npm run validate && npm test    # suite complète (≈ 3 min sur 2 cœurs), UNE seule fois, juste avant la pull request
python -m http.server 8000      # interface en local (pas de file://)
```

**Pas de suite complète au démarrage ni après chaque étape** : la CI la rejoue sur chaque PR et chaque push dessus (`ci.yml`). Pendant le travail : `npm run validate` et les seuls fichiers de tests du sujet (ils vivent à côté du module touché : `tests/planner/`, `tests/sync/`, `tests/calc/`, `tests/data/`…). Fichiers lourds (≈ 8 à 13 s chacun) : `tests/sync/engine-sim-*.test.mjs`, `tests/planner/batch-i2.test.mjs`, `tests/data/quiches-weeks.test.mjs`, `tests/planner/optional-slots-mandatory-*.test.mjs` ; ne les lancer seuls que si on touche leur sujet. **Un fichier de test dure au plus 15 s seul** : un nouveau test avec des boucles de graines se chronomètre (`npm run slow-tests -- <fichier>`) et se découpe au-delà (`docs/organisation-du-code.md`, « Tests lents »).

## Méthode de travail avec git (intégration GitHub native de Claude)

- Toujours `git push`, jamais le connecteur (`push_files`) : attacher le dépôt en écriture, cloner (`--depth 1`), branche `claude/<sujet>`, commit, `git push -u origin claude/<sujet>`, puis PR. Push autorisé d'office dès que l'utilisateur demande de travailler sur NutriCible.
- Ouvrir la PR en REST : `gh api repos/herbeth1u/NutriCible/pulls -f title=… -f head=claude/<sujet> -f base=main -F body=@fichier` (corps dans un fichier, modèle `.github/pull_request_template.md`). Ni `create_pull_request` (erreur 400), ni `gh pr create` (GraphQL indisponible).
- Le proxy refuse la suppression d'une branche distante (403) : pas de branche jetable.
- `git grep`, lire le seul fichier utile ; fichier hors plafond : le découper d'abord, en commit séparé.

## Pour toucher à… lis…

| Pour… | Lire | Puis ouvrir |
| --- | --- | --- |
| Ajouter ou modifier un repas, un aliment | `docs/procedures.md` | le dernier volume de la catégorie dans `data/meals/`, ou `data/foods/` |
| Changer le tirage ou une règle du planificateur | `docs/planificateur/` (le fichier du sujet) | `src/planner/README.md`, puis le module |
| Toucher à une action de l'interface | `docs/store.md` | `src/store/README.md`, puis le module |
| Changer le format des données | `docs/procedures.md` | `src/store/format/migrations.js` |
| Synchronisation entre appareils | `docs/synchronisation.md` | `src/sync/README.md`, puis le module |
| Historique, restauration, messages de commit | la section « Historique et restauration » de `docs/synchronisation.md` | `src/sync/README.md`, `src/sync/history.js`, `src/store/sync-history.js` |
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
- **Petits changements ciblés** plutôt que de tout réécrire.
- Workflows dans `.github/workflows/` : `ci.yml` (validation et tests à chaque pull request, à chaque push dessus, et à chaque push sur `main`), `vendor-vue.yml` (vendorisation de Vue) ; push refusé sans le droit « workflow » : les modifier à la main.
- Une PR par sujet, en français, fusionnée par l'utilisateur ; réorganisation : `chore(structure): …`, `test(repo): …`, `docs: …`.
