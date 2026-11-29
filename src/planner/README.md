# src/planner/

Planificateur de semaine : fonctions pures (aucun DOM, aucun Vue, aucun stockage). `src/planner.js` est la façade : elle réexporte les noms publics, et les importeurs (store, composants, tests) gardent ce chemin. Les sous-modules s'importent directement entre eux, jamais via la façade. Règles et format du planning : `docs/planificateur/`.

- `rng.js` : générateur à graine et tirages. Exports : `mulberry32`, `mixSeed`, `uint`, `pickOne`, `pickWeighted`, `sample`.
- `rules.js` : types de journée, créneaux, contextes, drapeaux de règles d'un repas, mois du planning. Exports : `PLAN_VERSION`, `dayTypeOf`, `isFixedType`, `slotsFor`, `contextsFor`, `optionalSlots`, `flagsOf`, `isLegume`, `isSalmon`, `isOffal`, `hasMilkCocoa`, `milkCocoaAllowed`, `foodIdsOf`, `withPlanMonth`, `monthOf`, `mealIndex`, `NEEDS`.
- `variety.js` : budget de répétitions de la semaine. Exports : `varietyBudget`, `mandatorySlotCount`, `repeatsAllowed`.
- `pool.js` : candidats d'un créneau, état de la semaine déjà tirée. Exports : `poolFor`, `stateOf`, `emptyState`, `baseFilter`, `canSalmon`, `canLegume`.
- `draw.js` : tirage d'un jour (niveaux de relâchement `LEVELS`, tentatives, score). Export : `drawDay`.
- `budget.js` : budget kcal de chaque jour, bornes des ajustements, copie d'un planning. Exports : `planBudgets`, `clampAdjust`, `clampAdjustWith`, `clonePlan`.
- `tune.js` : retouche des quantités d'un jour. Exports : `tuneOpts`, `tuneDay`, `tuneDayInPlan`, `dropTweaksOf`.
- `generate.js` : génération, régénération d'un jour, changement de type. Exports : `generateWeek`, `regenerateDay`, `setDayType`, `carryAdjust`.
- `audit.js` : avertissements d'un planning lu. Exports : `auditPlan`, `legumeCount`.
- `shopping.js` : liste de courses et son texte. Exports : `shoppingList`, `shoppingToText`, `RECIPE_GROUP`.
- `view.js` : lecture complète d'un planning, semaine type. Exports : `viewPlan`, `weekTypes`, `referenceKcal`.
- `plan-edit.js` : retrait, rétablissement, réalignement, remplacement équivalent. Exports : `removeMealAt`, `restoreMealAt`, `realignedDayAdjust`, `replacePlanMeal`.
- `swap-plan.js` : remplacement d'un seul repas (classement : `src/swap.js`). Exports : `swapCandidates`, `swapIssues`, `replacePlanMealAt`.
- `sanitize.js` : relecture d'un planning enregistré. Export : `sanitizePlan`.

## Ordre des dépendances

Un module n'importe que ceux qui le précèdent ; aucun cycle (`tests/repo/imports.test.mjs`).

1. `rng`, puis `rules` (feuilles) ;
2. `variety` ← `rules` ; `pool` ← `rules`, `variety` ; `draw` ← `rng`, `rules`, `pool` ;
3. `budget` et `tune` ← `rules` ; `generate` ← `rng`, `rules`, `pool`, `draw`, `budget`, `tune` ;
4. `audit` ← `rules`, `variety` ; `shopping` ← `rules` ; `view` ← `rules`, `budget`, `audit`, `shopping` ;
5. `plan-edit` ← `rules`, `budget`, `tune`, `view` ; `swap-plan` ← `rules`, `pool`, `budget`, `tune` ; `sanitize` ← `rules`, `rng`, `budget`.

Seuls les noms listés dans la façade sont publics ; les autres exports (`uint`, `poolFor`, `clonePlan`…) servent aux modules du dossier.
