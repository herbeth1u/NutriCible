# src/planner/

Planificateur de semaine : fonctions pures (aucun DOM, aucun Vue, aucun stockage). `src/planner.js` est la façade : elle réexporte les noms publics, et les importeurs (store, composants, tests) gardent ce chemin. Les sous-modules s'importent directement entre eux, jamais via la façade. Règles et format du planning : `docs/planificateur/`.

- `rng.js` : générateur à graine et tirages. Exports : `mulberry32`, `mixSeed`, `uint`, `pickOne`, `pickWeighted`, `sample`.
- `rules.js` : calories actives du jour, créneaux par seuils numériques (obligatoires, optionnels, de complétion d'un jour de cheat meal), drapeaux de règles d'un repas (dont plat en plusieurs fois), mois du planning. Exports : `PLAN_VERSION`, `SLOT`, `activeOf`, `isLongDay`, `slotsFor`, `completionSlots`, `slotOrder`, `optionalSlots`, `isLegume`, `isSalmon`, `isOffal`, `batchPartsOf`, `isBatch`, `foodIdsOf`, `withPlanMonth`, `monthOf`, `mealIndex`, `NEEDS`.
- `variety.js` : budget de répétitions de la semaine (les créneaux occupés par des parts d'un plat en plusieurs fois n'y comptent pas). Exports : `varietyBudget`, `mandatorySlotCount`, `repeatsAllowed`.
- `pool.js` : candidats d'un créneau (filtres numériques sur les calories actives, relâchables ; un plat en plusieurs fois n'y est jamais candidat sauf `allowBatch`), état de la semaine déjà tirée (dont `state.batch`, les parts de chaque plat en plusieurs fois). Exports : `poolFor`, `stateOf`, `emptyState`, `baseFilter`, `canLegume`.
- `draw.js` : tirage d'un jour (niveaux de relâchement `LEVELS`, tentatives, score, repas imposés `pinned` jamais relâchés) ; poids d'un repas. Exports : `drawDay`, `mealWeight`.
- `batch.js` : paquets de parts d'un plat en plusieurs fois d'une semaine (plat, jours, créneau), parts d'un jour à garder, jour complet. Exports : `planBatches`, `partsOf`, `dayComplete`, `packDay` = jour ordinaire (internes au dossier).
- `cheat-day.js` : jour de cheat meal (bloc « Repas plaisir » à ×1), repas ajoutés quand la dépense dépasse son kcal, puis tirés après les autres jours. Exports : `completeCheatDay`.
- `budget.js` : bilan de la semaine (`balanceWeek`), budget kcal de chaque jour, cible d'un jour, kcal du bloc cheat meal, bornes des ajustements, copie d'un planning. Exports : `planBalance`, `planBudgets`, `dayTarget`, `cheatKcalOf`, `clampAdjust`, `clampAdjustWith`, `clonePlan`.
- `tune.js` : retouche des quantités d'un jour (bornes propres au repas de récupération). Exports : `tuneOpts`, `tuneDay`, `tuneDayInPlan`, `dropTweaksOf`.
- `read.js` : lecture des jours d'un planning (repas, retouches, facteurs, totaux), partagée par la vue et le bilan hebdomadaire. Export : `readDays`.
- `week-macros.js` : bilan hebdomadaire des macros (manque par macro, jamais masqué) et seconde passe de retouche. Exports : `weekMacros`, `balanceWeekMacros`, `WEEK_MIN`, `MACRO_ORDER`.
- `keep-day.js` : changement des calories actives d'un jour ordinaire en gardant ses repas quand c'est possible (créneaux nouveaux ou invalides tirés, parts de plats en plusieurs fois gardées, retouches recalculées, garde-fous). Export : `keepDay` (interne au dossier).
- `generate.js` : génération (paquets de plats en plusieurs fois, reprise, puis seconde passe sur les macros de la semaine), régénération d'un jour (parts gardées), changement des calories actives (`keepDay`, sinon nouveau tirage) ou du cheat meal d'un jour. Exports : `generateWeek`, `regenerateDay`, `setDayActive`, `setDayCheat`, `carryAdjust`.
- `audit.js` : avertissements d'un planning lu (dont `batch` : plat en plusieurs fois à un autre nombre de parts que `batchParts`). Exports : `auditPlan`, `legumeCount`.
- `shopping.js` : liste de courses (compteurs par groupe et au total, repas où sert chaque aliment) et son texte. Exports : `shoppingList`, `shoppingToText`, `shoppingCountLabel`, `shopQty`, `RECIPE_GROUP`.
- `usage.js` : repas de la semaine qui contiennent un aliment (modale « Où est-il ? »). Export : `foodUsage`.
- `view.js` : lecture complète d'un planning (avec `week.macros`, bilan de la semaine). Export : `viewPlan`.
- `plan-edit.js` : retrait, rétablissement, réalignement, remplacement équivalent. Exports : `removeMealAt`, `restoreMealAt`, `realignedDayAdjust`, `replacePlanMeal`.
- `swap-plan.js` : remplacement d'un seul repas (classement : `src/swap.js` ; un plat en plusieurs fois n'est proposé que pour compléter un paquet). Exports : `swapCandidates`, `swapIssues`, `replacePlanMealAt`.
- `bulk-plan.js` : substitution en masse d'un aliment (remplace par rang chaque occurrence d'un repas par sa variante, retouches reportées ; échanges : `src/variants/bulk.js`). Export : `applyBulk`.
- `sanitize.js` : relecture d'un planning enregistré. Export : `sanitizePlan`.

## Ordre des dépendances

Un module n'importe que ceux qui le précèdent ; aucun cycle (`tests/repo/imports.test.mjs`).

1. `rng`, puis `rules` (feuilles) ;
2. `variety` ← `rules` ; `pool` ← `rules`, `variety` ; `draw` ← `rng`, `rules`, `pool` ; `batch` ← `rng`, `rules`, `pool`, `draw` ;
3. `budget`, `tune` et `read` ← `rules` ; `week-macros` ← `read`, `tune` ; `cheat-day` ← `rng`, `rules`, `pool`, `draw`, `budget` ; `generate` ← `rng`, `rules`, `pool`, `draw`, `batch`, `budget`, `cheat-day`, `tune`, `week-macros`, `keep-day` ;
4. `audit` ← `rules`, `variety` ; `shopping` ← `rules` ; `usage` ← `shopping` ; `view` ← `rules`, `budget`, `read`, `week-macros`, `audit`, `shopping` ;
5. `plan-edit` ← `rules`, `budget`, `tune`, `view` ; `keep-day` ← `rng`, `rules`, `pool`, `draw`, `batch`, `budget`, `tune`, `view` ; `swap-plan` ← `rules`, `pool`, `budget`, `tune` ; `sanitize` ← `rules`, `rng`, `budget` ; `bulk-plan` ← `swap-plan`.

Seuls les noms listés dans la façade sont publics ; les autres exports (`uint`, `poolFor`, `clonePlan`…) servent aux modules du dossier.
