# « Ma journée », semaine type et bilan hebdomadaire

Modèle de « Ma journée » (`src/day.js`), préférences enregistrées (`src/prefs.js`), semaine type effective et son budget (`src/week.js`), semaine d'origine de `data/days.json`.

`day.js`, `prefs.js`, `week.js` : fonctions pures, testées dans `tests/state.test.mjs` et `tests/week.test.mjs`. `day.js` : facteur de départ (`base`), facteur propre (`own`) et facteur global d'une journée, règle « le dernier changement l'emporte » ; `sanitizeDay` relit une journée enregistrée (`active` entier borné à 0 … `activity.max`, `cheat` booléen strict). `prefs.js` : toute préférence lue dans le stockage (filtres, tris, onglet) est **revalidée** à la lecture. `week.js` : `effectiveWeek` (la **semaine type effective**), `normalizeUserWeek` (forme stockée, `null` si la semaine est celle d'origine) et `weekPlan` (enveloppe de `balanceWeek` : budget de chaque jour et totaux de la semaine, `null` sans profil complet).

## Un jour = des calories actives et une case cheat meal

Un jour de « Ma journée » ou de la semaine type est `{ active, cheat }` : les calories actives mesurées par la montre (entier, 0 … `activity.max`) et la case cheat meal. Le budget du jour se déduit de ces deux valeurs et de la semaine (`docs/budget-de-la-semaine.md`). Dans « Ma journée », la dépense de repos vient du profil, les calories actives se saisissent par un curseur et un champ synchronisés, et la case cheat meal fait passer la demande du jour à `max(cheat.kcal, dépense)` ; sans profil complet, ces réglages se lisent mais n'ont pas de budget. Le jour seul (hors semaine) n'a pas de remboursement : son budget est sa demande.

## Semaine type

`data/days.json` ne contient que la **semaine d'origine** : 7 jours (Lundi à Dimanche) `{ label, active, cheat }` (375 kcal actives par jour de semaine, 0 le vendredi et le dimanche, 1 500 le samedi, cheat meal le mercredi). Elle sert de départ à l'onglet « Cibles et hypothèses » (budget de la semaine), de première génération du Planificateur et de référence pour les tests.

**Semaine type modifiable** : dans « Cibles et hypothèses », chaque jour a un champ de calories actives (curseur et champ synchronisés) et une case cheat meal. Le choix est stocké dans `state.user.week` (`null` = semaine d'origine, sinon 7 `{ active, cheat }` ; égale à l'origine, elle est stockée `null`), enregistré tout de suite (clé de stockage `week`) et revalidé au chargement et à la restauration (`normalizeUserWeek`) : entrée invalide = repli sur celle d'origine, liste de longueur différente de 7 ignorée, libellés toujours ceux de l'origine. Actions du store : `setWeekDay(index, patch)` et `resetWeek()`. `S.week` (store) est la semaine effective : l'onglet Cibles et `plannerCtx.week` la lisent, jamais `state.base.week` directement. Le Planificateur l'utilise pour la première génération, pour le bouton « Semaine type » et pour `sameAsTemplate` ; **un planning existant n'est jamais modifié automatiquement**.

## Bilan hebdomadaire

`weekPlan(week, profile, config)` appelle `balanceWeek` avec la dépense de repos du profil et rend, pour chaque jour, la dépense, la demande, le surplus, la coupe, le bonus reçu ou repris et le budget ; pour la semaine, le surplus, ce qui est remboursé, le **surplus non remboursé**, la dépense et le budget totaux. Le non remboursé est toujours affiché (invariant « somme des budgets = somme des dépenses + non remboursé »). Les cibles de macros de chaque jour (`weekTargets`) se calculent sur ce budget (`dayTarget`). Une semaine sans cheat meal, avec un ou plusieurs, ou entièrement active fonctionne : aucune règle ne fixe le nombre de jours de cheat meal. Le tableau du bilan est dans un `table-wrap` (défilement horizontal sur mobile étroit).
