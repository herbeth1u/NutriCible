# src/components/meals/

Tout ce qui affiche ou édite un repas.

- `MealsTab.js` : onglet Repas (recherche, filtres, curseurs, tri, création d'un repas perso).
- `MealCard.js` : carte d'un repas dans l'onglet (densité, macros, détail au clic).
- `MealDetail.js` : détail d'un repas (ingrédients, préparation, variante, notes) ; partagé par la carte, la fiche et le planificateur.
- `MealMacros.js` : kcal et macros d'un repas pour une portion, avec le temps de préparation.
- `IngredientList.js` : lignes d'ingrédients avec le switch Cru / Cuit.
- `MealFormDialog.js` : créer, modifier ou dupliquer un repas perso (aperçu en direct par `resolveMeal`) ; en duplication, édition et substitution, le nom suit les ⇄ tant qu'il n'est pas saisi (`src/variants/form-name.js`).
- `MealSheetDialog.js` : fiche complète d'un repas en popup (depuis « Ma journée » ou le planificateur).
- `MealSwapDialog.js` : remplacement d'un repas du planificateur (suggestions et recherche libre).
