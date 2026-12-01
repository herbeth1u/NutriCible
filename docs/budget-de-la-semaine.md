# Budget de la semaine : dépense, cheat meal, remboursement, bonus

Le calcul du budget kcal de chaque jour, dans `src/calc/balance.js` : fonctions pures, sans arrondi, sans DOM ni stockage, feuille de `src/calc/` (index : `src/calc/README.md`). C'est l'unique source de vérité de l'onglet Cibles, du Planificateur et du bilan de la semaine ; `src/week.js` (`weekPlan`, semaine type) et `src/planner/budget.js` (`planBalance`, planning) n'en sont que des enveloppes. Aucun budget n'est stocké : tout se recalcule à la lecture (invariants n° 2, 12 et 13 de `CLAUDE.md`). Les hypothèses nutritionnelles et leurs sources : `docs/hypotheses-et-sources.md`.

## Ce qu'un jour porte

Deux saisies seulement : ses **calories actives** (entier de 0 à `activity.max`, total actif du récapitulatif Garmin du jour, marche comprise) et une case **cheat meal**. La dépense de repos (`restKcal`) vient du profil : la valeur « au repos » de la montre si elle est saisie, sinon le métabolisme de base × `calc.activityFactor`. Le module n'est jamais appelé sans profil complet (`profileStatus.complete`) : il lève une `TypeError` sans dépense de repos valide.

Le total actif Garmin compte déjà la marche ; il ne faut pas y ajouter les calories d'une activité, qui contiennent leur propre part de repos (le repos serait compté deux fois).

## Algorithme de `balanceWeek(days, rest, params)`

`days` : au moins 2 jours `{ active, cheat, cheatKcal? }` (7 en production). La semaine est **circulaire** : la veille du premier jour est le dernier. `active` négatif ou non fini vaut 0.

1. **Dépense** `E = rest + active`.
2. **Demande** `D = cheat ? max(K, E) : E`, avec `K` = `cheatKcal` du jour (kcal réelles des repas cheat du jour, retirés compris : `cheatKcalOf`) sinon `cheat.kcal`.
3. **Surplus de la semaine** `S = Σ (D − E)` : toujours ≥ 0. Un jour de cheat meal dont la dépense dépasse `K` n'ajoute aucun surplus.
4. **Capacité de coupe** `room = cheat ? 0 : cutCap × rest` : la coupe ne porte que sur la part hors effort, jamais sur un jour de cheat meal.
5. **Remboursement par coupes égales** (remplissage d'eau) : le reste à rembourser se répartit à parts égales entre les jours encore ouverts, chacun plafonné à sa capacité, jusqu'à épuisement du surplus ou des capacités. Ce qui reste est le **surplus non remboursé** (`unrepaid`), jamais caché.
6. **Bonus** (si `rate` > 0), pour chaque jour `j` de grosse activité (`active ≥ fromActive`) ni de cheat meal, dont la veille n'est pas un jour de cheat meal : `min(maxKcal, rate × active[j])`, limité à la capacité restante du jour (`room − cut − déjà repris`). La veille le **reçoit** (`bonus`), le jour `j` le **rend** (`take`). Il n'y a aucun bonus le lendemain.
7. **Budget** `D − cut + bonus − take`.

Sorties : par jour `expenditure`, `demand`, `surplus`, `cut`, `bonus`, `take`, `budget` ; pour la semaine `surplus`, `repaid`, `unrepaid`, `expenditureTotal`, `budgetTotal`. `consumeActive(rest, K)` donne les calories actives qui « consomment » un cheat meal : `max(0, K − rest)`.

## Invariants (testés)

`tests/calc/balance-properties.test.mjs` les vérifie sur 500 semaines aléatoires reproductibles ; `tests/calc/balance.test.mjs` fige les valeurs de référence ; `tests/planner/budget.test.mjs` les vérifie sur des plannings générés.

1. Σ budgets = Σ dépenses + `unrepaid`.
2. 0 ≤ coupe ≤ capacité de chaque jour.
3. Les coupes sont égales entre les jours non saturés.
4. Le budget d'un jour de cheat meal vaut sa demande.
5. Σ bonus reçus = Σ bonus repris.
6. Monotonie : augmenter les calories actives d'un jour sans cheat meal n'augmente jamais `unrepaid`.
7. Avec `rate` = 0, budget = demande − coupe.

## Paramètres (`data/config.json`)

| Clé | Rôle |
| --- | --- |
| `cheat.kcal` | Demande plancher d'un jour de cheat meal et kcal du bloc cheat du recueil |
| `cheat.completeFrom` | Écart minimal (kcal) à partir duquel on complète un jour de cheat meal (`docs/planificateur/cheat-meal.md`) |
| `balance.cutCap` | Plafond de coupe par jour, en part de la dépense de repos |
| `balance.eveBonus.rate` | Part des calories actives du jour de la sortie donnée à sa veille ; 0 désactive le bonus |
| `balance.eveBonus.fromActive` | Calories actives minimales du jour de la sortie pour déclencher le bonus |
| `balance.eveBonus.maxKcal` | Plafond du bonus |
| `calc.fatPerKg` | Lipides en g/kg interpolés : `rest` à 0 kcal actives, `active` dès `fullAt` |
| `activity.max`, `activity.step` | Bornes du champ et du curseur des calories actives |

Les valeurs vivent uniquement dans `config.json` (jamais en dur dans le code) ; `scripts/validate/balance-config.js` les contrôle.

## Cibles de macros d'un jour (`dayTarget`)

- Énergie visée : le budget du jour dans une semaine ; hors semaine (« Ma journée », Substitutions), la demande du jour sans équilibrage.
- Protéines : `calc.protein.minPerKg` à `maxPerKg` × poids, milieu `mid`.
- Lipides : `fatPerKg(active)` × poids (interpolation linéaire entre `rest` et `active`).
- Glucides : `max(0, (kcal − mid × 4 − lipides × 9) / 4)`. Fibres : `calc.fiberPer1000kcal` par 1 000 kcal visées.

## Cas limites

| Situation | Règle |
| --- | --- |
| Semaine sans cheat meal | Surplus 0, aucune coupe ; le bonus s'applique quand même (il déplace des kcal entre deux jours) |
| Plusieurs cheat meals | Les surplus s'additionnent ; si les capacités ne suffisent pas, le reste est `unrepaid` et s'affiche |
| Cheat meal les 7 jours | Aucune capacité, aucun bonus : `unrepaid` = surplus, chaque budget = demande |
| Cheat meal avec dépense au-dessus de `K` | Aucun surplus ; le jour est complété par des repas (`docs/planificateur/cheat-meal.md`) |
| Cheat meal la veille ou le jour d'une grosse sortie | Aucun bonus pour cette paire |
| Capacité du jour de la sortie déjà consommée | Le bonus est réduit, jusqu'à 0 |
| Deux grosses sorties consécutives | Chacune donne un bonus à sa veille, repris sur elle-même |
| Calories actives vides, négatives, non numériques | Lues comme 0 ; au-delà de `activity.max`, ramenées au maximum ; arrondies à l'unité |
| Profil incomplet | Aucun appel au module : ni budget ni cible ; le Planificateur tire quand même avec `planner.fallbackRestKcal` |
| Changer un jour | Tous les budgets de la semaine se recalculent (l'application n'a pas de dates) |
| Arrondis | Aucun arrondi dans le calcul ; l'affichage arrondit à l'unité (`fmtInt`), une somme affichée peut donc différer de 1 kcal de la somme des lignes |
