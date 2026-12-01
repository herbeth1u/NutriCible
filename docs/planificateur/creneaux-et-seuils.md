# Planificateur : créneaux et seuils sur les calories actives

Quels créneaux a un jour, lesquels peuvent manquer, quels repas entrent dans le pool de chacun. Tout se décide sur le nombre de calories actives `a` du jour (`activeOf`, `src/planner/rules.js`) et sur les apports des repas : le Planificateur ne connaît aucune classe de jours. Contexte : `docs/planificateur/vue-d-ensemble.md`. Les valeurs ci-dessous sont celles de `config.planner` dans `data/config.json` (validées par `scripts/validate/planner-config.js`) ; leur origine mesurée : `docs/hypotheses-et-sources.md`.

## Seuils (`planner.activity`, `rules.milkCocoa`, `fallbackRestKcal`)

| Clé | Défaut | Effet |
| --- | --- | --- |
| `activity.effort.optionalFrom` | 200 | Créneau « Pendant l'effort » possible dès `a` ≥ 200 (optionnel) |
| `activity.effort.requiredFrom` | 750 | « Pendant l'effort » obligatoire dès `a` ≥ 750 |
| `activity.effort.share`, `candidates` | 0,6 ; 3 | Le repas d'effort est tiré parmi les 3 repas dont les kcal sont les plus proches de 0,6 × `a` |
| `activity.recovery.carbShare` | 0,10 | Glucides visés du repas de récupération : 10 % de `a` en kcal, soit `0,10 × a / 4` g |
| `activity.recovery.minCarbs` | 20 | « Récupération » n'existe que si ces glucides atteignent 20 g (donc `a` ≥ 800) |
| `activity.recovery.tweak` | `{ min: 0,6 ; max: 1,5 }` | Bornes de retouche des lignes du repas de récupération |
| `activity.recovery.minProteinPerKg` | 0,25 | Réglage validé par `validate-data.mjs` ; le code ne le lit pas à ce jour |
| `activity.longFrom` | 1000 | Dès `a` ≥ 1000 : petit-déjeuner « OK avant effort » (tag calculé, fibres limitées), déjeuner et dîner copieux, ordre « activité le matin » ; les protéines pèsent plus dans le score d'un jour long (`planner.score.proteinLong`) |
| `activity.bigMealMinKcal` | 700 | Taille minimale (kcal affichées) du déjeuner et du dîner d'un jour long |
| `rules.milkCocoa.fromActive` | 750 | Lait + cacao sucré admis dès `a` ≥ 750 |
| `fallbackRestKcal` | 2000 | Repos générique, utilisé seulement pour décider des créneaux optionnels quand le profil est incomplet (aucune donnée personnelle) |

## Créneaux d'un jour ordinaire (`slotsFor`)

- Petit-déjeuner, Déjeuner et Dîner toujours présents ; Collation (optionnelle).
- « Pendant l'effort » dès `optionalFrom` ; « Récupération » quand `carbShare × a / 4` atteint `minCarbs`. « Récupération » n'est jamais optionnelle : présente, elle est obligatoire.
- **Ordre** : dès `longFrom` (activité le matin) Petit-déjeuner, Pendant l'effort, Récupération, Déjeuner, Collation, Dîner ; en dessous (activité le soir) Petit-déjeuner, Déjeuner, Collation, Pendant l'effort, Récupération, Dîner.
- **Jour de cheat meal** : le créneau « Repas plaisir » ; les repas qui le complètent quand la dépense dépasse le bloc sont décrits dans `docs/planificateur/cheat-meal.md`. L'affichage (`slotOrder`) met « Repas plaisir » d'abord, puis les créneaux d'un jour ordinaire de même activité.

## Créneaux optionnels (`optionalSlots`)

La collation, et « Pendant l'effort » tant que `a` < `requiredFrom`. `drawDay` tire d'abord les créneaux obligatoires (le saumon et les légumineuses ne sont portés que par eux), puis les optionnels dans l'ordre de `optionalLast.priority` (`Collation`, puis `Pendant l'effort` : le dernier est le premier sacrifié). Un repas n'est candidat que si ses kcal tiennent dans `but × (1 + tol) − kcal déjà tirées` : `but` = budget du jour, à défaut `fallbackRestKcal + a` ; `tol` = `optionalLast.tol` (0,15). Aucun candidat : le créneau est absent de `meals` (ni `removed`, ni avertissement `empty-slot`). Les créneaux optionnels ne sont pas indépendants : la marge se réduit à chaque repas posé. Pour qu'ils sautent plus ou moins souvent, régler `tol`.

## Pool d'un créneau (`poolFor`, `byThresholds` dans `src/planner/pool.js`)

Le pool est l'ensemble des repas complets de la catégorie du créneau (saison, variété, plafonds de répétition : voir `docs/planificateur/variete.md` et `saisonnalite.md`), puis, au niveau de relâchement `numeric` :

- petit-déjeuner d'un jour long : repas portant le tag calculé « OK avant effort » ;
- déjeuner et dîner d'un jour long : repas d'au moins `bigMealMinKcal` ;
- « Pendant l'effort » : les `candidates` repas aux kcal les plus proches de `share × a` ;
- « Récupération » : autant de repas aux glucides les plus proches de `carbShare × a / 4` g ;
- lait + cacao : seulement dès `milkCocoa.fromActive`, à tous les niveaux.

Les seuils portent sur la valeur affichée (`roundDisplay`, invariant n° 11 de `CLAUDE.md`). Les « plus proches » se calculent sur tous les repas du créneau, **avant** les plafonds de répétition : ils restent les mêmes toute la semaine, et quand ils sont pris le créneau reste vide (omis s'il est optionnel) au lieu de glisser vers des repas plus éloignés. Un jour de cheat meal n'a que des blocs `cheat` dans son créneau « Repas plaisir ».

## Retouches du repas de récupération

`tune.excludeCategories` vaut `["Pendant l'effort", "Repas plaisir"]` : le repas de récupération est retouchable, entre les bornes `activity.recovery.tweak` (×0,6 à ×1,5) au lieu de celles du type d'aliment. Le plafond `tune.maxTweaks` et les poids ne changent pas. Voir `docs/planificateur/retouches-de-quantites.md`.

## Tests

`tests/planner/numeric-rules.test.mjs` (créneaux pour `a` = 0, 199, 200, 749, 750, 799, 800, 999, 1000, 1500, 2500 ; bornes exactes ; ordre matin ou soir ; lait + cacao à 749 et 750 ; filtres numériques et relâchement ; pool du cheat meal), `tests/planner/optional-slots.test.mjs` et `optional-rules.test.mjs` (créneaux obligatoires jamais omis, marge de kcal, priorité, sans profil, `empty-slot`, validation de la config).
