# docs/planificateur/

Règles du planificateur de semaine. Code : `src/planner/` (21 modules, index dans `src/planner/README.md` ; `src/planner.js` en est la façade), `src/swap.js` et `src/tweaks.js`. Réglages : `config.planner` dans `data/config.json`. Une règle du planificateur s'écrit ici, jamais dans `CLAUDE.md`. Le budget kcal de chaque jour n'est pas une règle du planificateur : il vient de `balanceWeek` (`docs/budget-de-la-semaine.md`).

- `vue-d-ensemble.md` : format du planning (version 2), valeurs dérivées par `viewPlan`, tirage à graine, règles dures, niveaux de repli (`LEVELS`), légumineuses.
- `creneaux-et-seuils.md` : créneaux d'un jour selon ses calories actives, créneaux optionnels, filtres numériques des pools, repas de récupération.
- `cheat-meal.md` : jour de cheat meal (bloc, demande, surplus, complément par des repas de créneaux).
- `macros-de-la-semaine.md` : bilan des macros de la semaine, seconde passe, manque toujours affiché.
- `variete.md` : plafond par repas, budget de répétitions, poids du tirage, plats en plusieurs fois (parts hors variété, tirage des paquets), avertissements `variety`, `repeat-cap` et `batch`.
- `ajustements-et-retraits.md` : changement des calories actives d'un jour (repas gardés, parts d'un plat en plusieurs fois comprises), curseurs de la semaine et du jour, repas retirés, facteur, écart, conservation.
- `retouches-de-quantites.md` : retouche de quelques lignes d'aliments, niveaux bleu et jaune, bornes.
- `saisonnalite.md` : mois de référence, mois propre à un planning, `mealInSeason`, repas hors saison.
- `remplacement-d-un-repas.md` : classement des repas proches, suggestions, recherche libre, pastilles, plat en plusieurs fois proposé pour compléter un paquet, remplacement par rang.
- `liste-de-courses.md` : compteurs de la liste de courses (total et par type), `shopQty`, `foodUsage`, modale « Où est-il ? », invariants.
