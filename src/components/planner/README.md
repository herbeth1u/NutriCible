# src/components/planner/

Onglet « Planificateur » : sept composants Vue qui lisent le planning dérivé du store (`S.planView`) et appellent ses actions. Aucun état propre, rien n'est stocké ; le moteur de tirage est dans `src/planner.js` (façade de `src/planner/`).

- `PlannerTab.js` : l'onglet. En-tête (mois, génération, annulation, semaine type), curseur d'ajustement de la semaine, avertissements et informations de la semaine ; monte un `PlannerDay` par jour, puis le bilan et la liste de courses.
- `PlannerDay.js` : la carte d'un jour (prop `d`, un élément de `planView.days`) : calories actives et case cheat meal du jour, avertissements du jour, tableau des repas (fiche, remplacer, retirer, rétablir), ajustement du jour, réalignement, régénération, ajout à « Ma journée ».
- `PlannerSummary.js` : le bilan de la semaine (totaux, moyenne, légumineuses, apports contre dépense, solde hebdomadaire).
- `PlannerShopping.js` : la liste de courses dédoublonnée, regroupée par type, avec les compteurs (total et par type), « Copier la liste » et le bouton « Où ? » de chaque ligne.
- `ShoppingUsageDialog.js` : la modale « Où est-il ? » (prop `foodId`) : les repas de la semaine qui contiennent l'aliment, avec ⇄ (remplacer le repas) et ✕ (retirer le repas) ; inscrite dans `DIALOGS` de `src/components/App.js` sous le nom `shoppingUsage` ; son bouton « Substituer cet aliment partout » (aliments seulement, désactivé sans repas) ouvre `bulkChoose`.
- `BulkChooseDialog.js` : « Remplacer <aliment> partout » (prop `foodId`) : `SubstitutePanel` sur la quantité totale de la semaine, avec pastilles « hors saison » et « déjà dans N repas » ; choisir un aliment ouvre `bulkPreview`. Inscrite sous le nom `bulkChoose`.
- `BulkPreviewDialog.js` : « Substituer <aliment> partout » (props `foodId`, `newFoodId`, `basis`) : une ligne par repas distinct (case, repas d'origine, changement, nom, préparation et note, pastilles), tableau puis cartes sous 640 px ; « Appliquer » appelle `S.applyBulkSubstitution`. Inscrite sous le nom `bulkPreview`.

## Ordre des dépendances

`PlannerTab` importe `PlannerDay`, `PlannerSummary` et `PlannerShopping` ; `PlannerDay`, `PlannerSummary` et `ShoppingUsageDialog` importent des composants partagés de `src/components/common/` (`TweakMark`, `Bar`, `Modal`). `BulkChooseDialog` importe `SubstitutePanel` (`src/components/substitution/`). `ShoppingUsageDialog`, `BulkChooseDialog` et `BulkPreviewDialog` ne sont importés que par `src/components/App.js` (comme `MealSwapDialog`, qu'il ouvre par-dessus lui). Tous importent `src/store.js`, `src/calc.js` ; aucun n'importe `PlannerTab` (aucun cycle, `tests/repo/imports.test.mjs`).
