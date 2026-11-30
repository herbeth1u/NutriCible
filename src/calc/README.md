# src/calc/

Calcul de NutriCible : fonctions pures (aucun DOM, aucun Vue, aucun stockage). `src/calc.js` est la façade : elle réexporte tous les noms publics, et les importeurs (store, composants, planificateur, tests) gardent ce chemin. Les sous-modules s'importent directement entre eux, jamais via la façade. Invariant : une seule fonction de calcul, `resolveMeal` (`meal.js`) ; aucun total n'est stocké. Modèle et flux : `docs/architecture.md`.

- `macros.js` : types partagés (`Macros`, `Food`, `MealDef`…) et opérations sur les macros. Exports : `MACRO_KEYS`, `zero`, `scale`, `add`, `sum`, `normPer100`.
- `format.js` : affichage arrondi à l'unité, typographie française, normalisation des recherches. Exports : `roundDisplay`, `fmtNum`, `fmtInt`, `fmtSigned`, `fmtPct`, `fmtKcal`, `fmtG`, `fmtQty`, `fmtPer100`, `unitOf`, `normalize`.
- `cooking-states.js` : états cru, cuit et surgelé, conversion des quantités et des valeurs pour 100 g. Exports : `RAW_STATES`, `side`, `isConvertible`, `otherState`, `weighState`, `stateLabel`, `convertQty`, `per100In`, `per100ToRef`.
- `food-index.js` : index des aliments visibles, aliments composés, contrôle des kcal, unicité des noms. Exports : `recipePer100`, `buildFoodIndex`, `kcalWarning`, `nameTaken`.
- `meal.js` : résolution d'un repas, repas retouché, impact d'une modification d'aliment. Exports : `densityOf`, `autoTags`, `resolveMeal`, `withQuantities`, `foodImpact`.
- `filters.js` : recherche, filtres combinables et tri des repas. Exports : `defaultFilters`, `filterMeals`, `sortMeals`.
- `totals.js` : totaux d'une journée, facteur de portion, bilan hebdomadaire. Exports : `dayTotals`, `fitFactor`, `weekReport`.
- `profile.js` : profil vide, dépense énergétique et cibles par type de journée ou par jour `{ active, cheat }`. Exports : `emptyProfile`, `profileStatus`, `bmr`, `restKcal`, `activeKcal`, `targetFor`, `allTargets`, `fatPerKg`, `dayTarget`.
- `balance.js` : budget de la semaine (dépense, demande, surplus du cheat meal, coupes égales, bonus de la veille d'une grosse sortie), sans arrondi. Exports : `balanceParams`, `balanceWeek`, `consumeActive`.
- `texts.js` : textes à copier (un repas, une journée). Exports : `mealToText`, `dayToText`.

## Ordre des dépendances

Un module n'importe que ceux qui le précèdent ; aucun cycle (`tests/repo/imports.test.mjs`).

1. `macros`, `format`, `profile`, `balance` (feuilles) ;
2. `cooking-states` ← `macros` ; `totals` ← `macros` ; `filters` ← `format` ;
3. `food-index` ← `macros`, `format`, `cooking-states` ; `texts` ← `format`, `cooking-states` ;
4. `meal` ← `macros`, `format`, `../season.js`.

Tous les exports sont publics : un nouvel export apparaît dans la façade sans autre changement, et s'ajoute à la liste ci-dessus.
