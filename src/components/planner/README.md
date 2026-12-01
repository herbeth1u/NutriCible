# src/components/planner/

Onglet « Planificateur » : quatre composants Vue qui lisent le planning dérivé du store (`S.planView`) et appellent ses actions. Aucun état propre, rien n'est stocké ; le moteur de tirage est dans `src/planner.js` (façade de `src/planner/`).

- `PlannerTab.js` : l'onglet. En-tête (mois, génération, annulation, semaine type), curseur d'ajustement de la semaine, avertissements et informations de la semaine ; monte un `PlannerDay` par jour, puis le bilan et la liste de courses.
- `PlannerDay.js` : la carte d'un jour (prop `d`, un élément de `planView.days`) : calories actives et case cheat meal du jour, avertissements du jour, tableau des repas (fiche, remplacer, retirer, rétablir), ajustement du jour, réalignement, régénération, ajout à « Ma journée ».
- `PlannerSummary.js` : le bilan de la semaine (totaux, moyenne, légumineuses, apports contre dépense, solde hebdomadaire).
- `PlannerShopping.js` : la liste de courses dédoublonnée, regroupée par type, avec « Copier la liste ».

## Ordre des dépendances

`PlannerTab` importe les trois autres ; `PlannerDay` et `PlannerSummary` importent des composants partagés de `src/components/common/` (`TweakMark`, `Bar`). Les quatre importent `src/store.js`, `src/calc.js` ; aucun n'importe `PlannerTab` (aucun cycle, `tests/repo/imports.test.mjs`).
