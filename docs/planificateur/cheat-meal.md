# Planificateur : jour de cheat meal

Un jour peut porter la case « cheat meal » : son créneau « Repas plaisir » reçoit un bloc `cheat` du recueil (macros estimées, kcal fixes), et le jour ne se règle plus comme les autres. Code : `src/planner/cheat-day.js` (complément), `src/planner/budget.js` (kcal du bloc), `src/planner/read.js` (facteur de portion). Budget et surplus : `docs/budget-de-la-semaine.md`. Créneaux : `docs/planificateur/creneaux-et-seuils.md`.

## Tirage

- Le créneau « Repas plaisir » est tiré parmi les repas portant un bloc `cheat` (`poolFor`). Les autres repas de la catégorie « Repas plaisir » (pizzas, cheesecakes) ne sont jamais tirés par le Planificateur.
- Les jours de cheat meal sont tirés **en premier** par `generateWeek` ; une fois les autres jours tirés, ils sont complétés (`completeCheatDay`) avec les repas déjà pris de la semaine en vue. `regenerateDay`, `setDayCheat` et `setDayActive` (qui ne garde jamais les repas d'un jour de cheat meal) tirent le jour de nouveau puis le complètent.
- Pas d'exigence de légumineuses un jour de cheat meal ; seul l'avertissement de semaine signale un minimum non tenu. Les repas qui complètent le jour respectent le plafond de saumon de la semaine. Aucune retouche de quantités sur ce jour (`tuneDay` renvoie une liste vide) ; `keepDay` ne s'applique pas.
- Sans bloc `cheat` disponible dans le pool : avertissement `empty-slot`, et la demande retombe sur `cheat.kcal`.

## Demande, surplus et complément

`K` = kcal réelles du ou des blocs `cheat` du jour, repas retirés compris (`cheatKcalOf` : retirer le cheat meal ne déplace pas les budgets des autres jours), sinon `cheat.kcal`. `E` = dépense du jour. La demande vaut `max(K, E)`.

| Situation | Effet |
| --- | --- |
| `E` < `K` | Le bloc est seul : le jour est en surplus de `K − E` (affiché, remboursé par les coupes des autres jours). Aucun repas d'effort n'est ajouté |
| `K` ≤ `E` < `K` + `cheat.completeFrom` | Rien n'est ajouté ; l'écart reste visible |
| `E` ≥ `K` + `completeFrom` | `completeCheatDay` ajoute des repas de créneaux, un à la fois, dans l'ordre Pendant l'effort (si `a` ≥ `optionalFrom`), Récupération (si présent), Collation, Dîner, Déjeuner, Petit-déjeuner, tant que le total ajouté reste sous `(E − K) × (1 − tol)` ; leurs pools sont ceux d'un jour ordinaire de même activité |

S'il manque encore de l'énergie après tous les créneaux, l'avertissement `kcal-gap` s'affiche.

## Lecture (`viewPlan`)

- Le facteur de départ (`base`) ne porte que sur les repas **ajoutés** : il ramène le jour à son budget, bloc compris (`fixedKcal`). Les ajustements (semaine, jour) multiplient ensuite tout le jour, **bloc compris** : le bloc a pour facteur l'ajustement seul (`mult`), les autres repas `base × mult` ; chaque repas lu porte son `factor`. Le curseur d'ajustement du jour existe donc aussi quand le jour se réduit au bloc (budget et surplus ne bougent pas : seul l'écart au budget se lit). « Réaligner sur la cible » vise `budget / (fixedKcal + scaled.kcal × base)`.
- Le jour expose `surplus` (`D − E`) et, en bas de la carte, les calories actives qui suffiraient à consommer le cheat meal (`consumeActive`, absent quand la dépense dépasse déjà `K`).
- Le budget d'un jour de cheat meal vaut sa demande ; il ne reçoit ni ne rend de bonus, et ne subit aucune coupe.

## Tests

`tests/planner/cheat-day.test.mjs` (dépense sous `K` : bloc seul ; entre `K` et `K` + `completeFrom` : rien ; au-dessus : complément dans l'ordre, facteur sur les repas ajoutés seulement, localité, sans profil), `tests/planner/budget.test.mjs` (Σ budgets = Σ dépenses + non remboursé sur des plannings générés, semaines à 0, 1 et 2 cheat meals), `tests/planner/regenerate.test.mjs` (`setDayActive` et `setDayCheat` ne touchent pas aux repas des autres jours).
