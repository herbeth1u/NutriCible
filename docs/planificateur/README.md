# docs/planificateur/

Règles du planificateur de semaine. Code : `src/planner/` (14 modules, index dans `src/planner/README.md` ; `src/planner.js` en est la façade), `src/swap.js` et `src/tweaks.js`. Réglages : `config.planner` dans `data/config.json`. Une règle du planificateur s'écrit ici, jamais dans `CLAUDE.md`.

- `vue-d-ensemble.md` : format du planning, valeurs dérivées par `viewPlan`, tirage à graine, règles dures, niveaux de repli (`LEVELS`), légumineuses.
- `variete.md` : plafond par repas, budget de répétitions, poids du tirage, avertissements `variety` et `repeat-cap`.
- `creneaux-optionnels.md` : créneaux qui peuvent manquer, marge de kcal, ordre de décision.
- `ajustements-et-retraits.md` : curseurs de la semaine et du jour, repas retirés, facteur, écart, conservation.
- `retouches-de-quantites.md` : retouche de quelques lignes d'aliments, niveaux bleu et jaune, bornes.
- `saisonnalite.md` : mois de référence, mois propre à un planning, `mealInSeason`, repas hors saison.
- `remplacement-d-un-repas.md` : classement des repas proches, suggestions, recherche libre, pastilles, remplacement par rang.
