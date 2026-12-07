# Architecture : carte des modules et des flux de données

Application statique sans build. Au démarrage, `init` (`src/store/init.js`) lit `data/manifest.json` puis les fichiers qu'il liste (`fetch` avec `cache: 'no-cache'`), les assemble avec `assembleData` (`src/data-loader.js`) et remplit `state.base` ; tout le reste (macros, filtres, totaux, planning, export) est dérivé à la volée par `src/calc.js` et les modules purs, puis lu par les composants. Les modules du planificateur sont décrits dans `docs/planificateur/`.

```
index.html · src/main.js · src/vue.js · src/store.js (façade) · src/store/ (état, valeurs dérivées, persistance préfixée et actions de l'interface en 20 modules ; index : src/store/README.md) · src/calc.js (façade) · src/calc/ (calcul en 10 modules ; index : src/calc/README.md) · src/notion-export.js · src/store/format/ (modèle des données utilisateur en 2 modules ; index : src/store/format/README.md) · src/data-loader.js (assemble les volumes de data/ d'après le manifeste)
src/day.js (modèle de « Ma journée ») · src/prefs.js (filtres, tris et onglet enregistrés) · src/week.js (semaine type effective, budget de la semaine type par `balanceWeek`) · src/season.js (fenêtre de mois `months` des aliments, `seasonMonths` des repas, mois de référence du Planificateur : `isMonth`, `effectiveMonth`, `mealInSeason`, `monthsRunsLabel`)
src/substitute.js (substitution d'aliments : aliments proches, quantité équivalente, variante identique)
src/activity.js (calories actives d'un jour : lecture bornée d'une saisie et son message ; testé dans `tests/activity.test.mjs`)
src/swap.js (remplacement d'un seul repas du planificateur : classement des repas proches par kcal, protéines et glucides)
src/planner.js (façade) · src/planner/ (planificateur de semaine en 21 modules : tirage à graine, budgets, règles dures, jour de cheat meal, calories actives d'un jour sans tout retirer, ajustements de portions, retouches de quantités, macros de la semaine, repas retirés, liste de courses ; index : src/planner/README.md)
src/tweaks.js (retouches de quantités : niveaux, repas retouché, textes ; partagé par src/planner/, day.js, src/store/ et l'interface)
src/components/   interface Vue : App.js (coque) et un dossier par domaine (index : src/components/README.md)
                  common/ (Modal, Bar, Pills, TweakMark, FoodPicker, ActiveKcalField) · meals/ (MealsTab, MealCard, MealDetail, MealMacros, IngredientList, MealFormDialog, MealSheetDialog, MealSwapDialog)
                  planner/ (PlannerTab, PlannerDay, PlannerSummary, PlannerShopping) · foods/ (FoodsTab, FoodFormDialog, FoodDeleteDialog)
                  substitution/ (SubstitutionsTab, SubstitutePanel, SubstituteDialog) · day/ (MyDayPanel) · targets/ (TargetsTab, TargetsBalance, ProfileDialog) · backup/ (ExportDialog) · sync/ (SyncIndicator, SyncDialog)
data/             manifest.json · meals/ (volumes de repas) · foods/ (volumes d'aliments) · internal-ingredients.json · days.json (semaine d'origine) · config.json
scripts/          validate-data.mjs (lanceur) · validate/ (contrôles de data/ en 12 modules ; index : scripts/validate/README.md)
tests/            node --test ; tests/repo/ : taille, imports, index, façades, chemins cités ; tests/data/ : validation, manifeste, règles du recueil
docs/             documentation par sujet        vendor/  Vue vendorisé
```

- `calc.js` (façade) et `src/calc/` : fonctions pures (aucun DOM, stockage ni Vue) : macros, conversion cru/cuit, aliments composés, densité, tags, filtres, tri, cibles, budget de la semaine (`balance.js` : `balanceWeek`, `docs/budget-de-la-semaine.md`). `resolveMeal`, la seule fonction de calcul d'un repas, est dans `src/calc/meal.js`.
- `src/store/format/` : relecture sûre des données utilisateur et migrations de format (détail : `docs/modele-de-donnees.md`).
- `src/sync/` : synchronisation entre appareils (horloge, fusion, moteur, fournisseur GitHub ; détail : `docs/synchronisation.md`, index : `src/sync/README.md`).
- `substitute.js` : fonctions pures, testées dans `tests/substitute.test.mjs`. Classement des aliments proches (même type, répartition de macros), quantité équivalente en kcal, protéines ou glucides, recherche libre, construction de la variante, détection d'une variante identique (même emplacement, mêmes aliments et quantités). Aucun calcul de macros : les totaux restent dérivés par `resolveMeal`.
- Les composants sont des objets avec `template` (compilé dans le navigateur, build ESM avec compilateur).
