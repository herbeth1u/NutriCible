# Planificateur : format du planning, tirage et règles dures

Ce fichier décrit le planificateur de semaine (`src/planner/`, index et ordre des dépendances dans `src/planner/README.md`) : ce que stocke un planning, ce que `viewPlan` en dérive, le tirage à graine et les règles dures. Les autres sujets ont chacun leur fichier : voir `docs/planificateur/README.md`.

`src/planner/` : fonctions pures, testées dans `tests/planner/` (détail : `docs/verifications.md`) ; `src/planner.js` est la façade qui réexporte les noms publics.

## Planning et contexte

Un planning (`state.plan`, clé de stockage `plan`) ne stocke que des **choix** : `{ v, seed, month, adjust, days: [{ label, active, cheat, seed, adjust, meals: [[créneau, idRepas]], removed: [[créneau, idRepas]], tweaks? }] }`, avec `v` = `PLAN_VERSION` (2). Un jour porte ses calories actives (`active`, entier) et sa case cheat meal (`cheat`, booléen). Le budget de chaque jour, le facteur de portion, l'écart, le bilan, les avertissements (`auditPlan`) et la liste de courses sont **dérivés à la volée** par `viewPlan` (invariant « aucun total stocké »). `sanitizePlan` relit un planning enregistré (`active` entier borné à 0 … `activity.max`, `cheat` booléen strict) et renvoie `null` si un jour n'a pas de calories actives numériques : l'utilisateur régénère.

Le contexte `ctx` (store : `plannerCtx`) est `{ meals, mealIdx, config, profile, week, month }` : `profile` est le profil complet ou `null`, `week` la semaine type effective (7 jours `{ label, active, cheat }`), `month` le mois de référence (`docs/planificateur/saisonnalite.md`).

## Budget de chaque jour

`planBalance(ctx, plan)` (`src/planner/budget.js`) appelle `balanceWeek` avec `{ active, cheat, cheatKcal }` de chaque jour (`cheatKcal` : kcal des blocs cheat du jour, retirés compris) et rend les budgets, le surplus du cheat meal, les coupes, les bonus et le surplus non remboursé de la semaine ; `null` sans profil complet. Le calcul est décrit dans `docs/budget-de-la-semaine.md`, jamais redéfini ici. `dayTarget(ctx, day, budget)` donne les cibles de macros du jour sur ce budget.

## Tirage

Générateur à graine (`mulberry32`), `attempts` tirages par jour dont on garde le meilleur (score : portion proche de ×1, protéines dans la fourchette, fibres vers la cible), puis `fitFactor` ; même graine et mêmes données = même semaine. Ordre de `generateWeek` : jours de cheat meal (leur bloc) ; paquets de plats en plusieurs fois (`planBatches`, `docs/planificateur/variete.md` : leurs parts sont posées sur leurs jours avant tout tirage) ; jours à légumineuses ; autres jours du plus contraint au moins contraint ; complément des jours de cheat meal (`docs/planificateur/cheat-meal.md`) ; retouche des quantités de chaque jour ordinaire (`docs/planificateur/retouches-de-quantites.md`) ; seconde passe sur les macros de la semaine (`docs/planificateur/macros-de-la-semaine.md`).

Créneaux, pools et seuils sur les calories actives : `docs/planificateur/creneaux-et-seuils.md`.

## Règles dures et niveaux de repli

Règles : au moins `rules.minLegumeMeals` repas à légumineuses dans la semaine, saumon au plus `rules.maxSalmonMeals` repas (2 par défaut, 0 permis), abats au plus une fois (`rules.maxOffalPerWeek`), variété minimale (`docs/planificateur/variete.md`), saison (`docs/planificateur/saisonnalite.md`). Si l'une est impossible, `LEVELS` (`src/planner/draw.js`) la relâche dans cet ordre, et l'avertissement s'affiche :

1. légumineuses, filtres numériques, sans répétition ;
2. idem sans les filtres numériques (`numeric` faux) ;
3. idem avec répétitions permises (plafonds levés, mais on garde les repas les moins utilisés) ;
4. un créneau peut rester vide.

Les parts d'un plat en plusieurs fois ne sont jamais tirées par `LEVELS` : `drawDay` les reçoit imposées (`pinned`) et aucun niveau ne les relâche. Un jour imposé qui finit au niveau 4 avec un créneau obligatoire vide fait recommencer la semaine (nouveaux paquets), jusqu'à 5 fois, puis la semaine est générée sans paquet.

Les plafonds d'abats et de saumon ne se relâchent jamais.

Saumon : un repas est « au saumon » dès qu'une de ses lignes porte un identifiant de `rules.salmonFoods` ; il compte pour 1 quel que soit le nombre de lignes. `stateOf` compte les repas au saumon des autres jours (cheat meal et repas posés à la main compris) ; `baseFilter`, `drawDay` et le complément d'un jour de cheat meal en déduisent `salmonLeft = max(0, maxSalmonMeals − saumon déjà pris)`, et `poolFor` écarte tout repas au saumon quand il vaut 0 : la semaine en contient 0, 1 ou 2 (`maxSalmonMeals`), jamais plus, et aucun jour n'est réservé au saumon. Une retouche manuelle (échange, ajout) peut dépasser le plafond, comme pour les abats : `auditPlan` émet alors l'avertissement `salmon` (« Saumon : N repas cette semaine (maximum M). ») et la fenêtre « Remplacer un repas » affiche la pastille « Plafond de saumon ». Zéro repas au saumon ne donne aucun avertissement.

Légumineuses : `generateWeek` choisit `min(minLegumeMeals, jours ordinaires)` jours qui devront en contenir une (graine dérivée, de préférence des jours où `canLegume`), `drawDay` reçoit `legume`. `regenerateDay`, `setDayActive` et `setDayCheat` tirent le jour directement avec une légumineuse si les autres jours en ont moins que le minimum (`stateOf` les compte) ; elles ne modifient **jamais un autre jour** : si le minimum est impossible à tenir (jour passé en cheat meal, par exemple), seul l'avertissement de semaine s'affiche. `auditPlan` émet un seul avertissement `legume`, de semaine ; `viewPlan.week.legumes = { count, min }`.

## Lecture (`viewPlan`)

Par jour : `items`, `removedItems`, `totals`, `base`, `mult`, `factor`, `adjusted`, `budget`, `expenditure`, `demand`, `surplus`, `cut`, `bonus`, `take`, `target`, `delta` (écart au budget). Pour la semaine : apports, dépense, solde (`balance` et `status` : maintien, surplus ou déficit à `planner.balanceTolerance` près), `budgetTotal`, `surplus`, `repaid`, `unrepaid`, `legumes`, `macros`. Avertissements : `warnings` (niveau `warn` ou `info`) ; en plus des règles dures, `unrepaid` (surplus du cheat meal que les coupes ne remboursent pas), `bonus` et `bonus-take` (information : kcal reçues ou reprises pour une grosse activité), `macro-week` (manque de macros de la semaine) et `kcal-gap` (budget hors de portée avec ces repas).
