# src/components/meals/

Tout ce qui affiche ou édite un repas.

- `MealsTab.js` : onglet Repas (recherche, filtres, curseurs, tri, création d'un repas perso, bouton « Améliorer mes repas avec une IA » et bandeau « Annuler »).
- `MealCard.js` : carte d'un repas dans l'onglet (densité, macros, détail au clic).
- `MealDetail.js` : détail d'un repas (ingrédients, préparation, variante, notes) ; partagé par la carte, la fiche et le planificateur.
- `ImproveMealsDialog.js` : « Améliorer mes repas avec une IA » (lot D) : un seul prompt pour tous les repas perso, volet IA, aperçu avant / après avec une case par repas, application ; le bandeau « Annuler » est dans `MealsTab.js`.
- `MealMacros.js` : kcal et macros d'un repas pour une portion, avec le temps de préparation.
- `IngredientList.js` : lignes d'ingrédients avec le switch Cru / Cuit.
- `MealFormDialog.js` : créer, modifier ou dupliquer un repas perso (aperçu en direct par `resolveMeal`) ; en duplication, édition et substitution, le nom suit les ⇄ tant qu'il n'est pas saisi (`src/variants/form-name.js`).
- `meal-lines.js` : lignes d'ingrédients du formulaire (quantités cru / cuit et portions, ajout, retrait, substitution intégrée). Export : `useMealLines`.
- `meal-save.js` : enregistrement du formulaire (repas source et cible d'une substitution, variante identique existante). Export : `useMealSave`.
- `MealSheetDialog.js` : fiche complète d'un repas en popup (depuis « Ma journée » ou le planificateur).
- `MealSwapDialog.js` : remplacement d'un repas du planificateur (suggestions et recherche libre).
