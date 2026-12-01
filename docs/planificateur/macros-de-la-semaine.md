# Planificateur : bilan des macros de la semaine

Après le tirage et la retouche des 7 jours, le Planificateur compare les apports de la semaine à la somme des cibles et, si une macro est en retard, lance une seconde passe de retouches. Un manque restant s'affiche, il n'est jamais caché. Code : `src/planner/week-macros.js` (`weekMacros`, lu par `viewPlan` et `audit.js` ; `balanceWeekMacros`, appelée par `generateWeek`). Contexte : `docs/planificateur/vue-d-ensemble.md`.

## Bilan (`weekMacros`, `viewPlan().week.macros`)

Pour chaque macro : `{ intake, target, ratio, min, missing, ok }` et la liste `short` des macros sous leur seuil. `null` sans profil complet (pas de cibles). Seuils, dans l'ordre de priorité (`WEEK_MIN`) :

| Priorité | Macro | Seuil de la semaine |
| --- | --- | --- |
| 1 | Protéines | Au moins le minimum du jour, cumulé sur la semaine |
| 2 | Glucides | 90 % ou plus de la cible (calculée sur le budget de chaque jour, cheat meal compris) |
| 3 | Fibres | 95 % ou plus de la cible |
| 4 | Lipides | 20 % ou plus des kcal de la semaine |

Les glucides passent avant les lipides : l'énergie du jour est fixée, un gramme de lipides se paie en glucides. Les retouches seules ne tiennent pas lipides et glucides ensemble dans une semaine sans cheat meal : c'est assumé, les glucides d'abord.

## Seconde passe (`balanceWeekMacros`)

Pour chaque macro en retard, dans l'ordre de priorité, deux tours au plus : les jours ordinaires, du plus gros budget au plus petit, sont retouchés de nouveau (`tuneDayInPlan`) avec une cible relevée de leur part du manque et un poids ×4 sur la macro en retard. Une retouche n'est gardée que si le bilan de la semaine s'améliore dans l'ordre de priorité (jamais une macro prioritaire dégradée pour une autre) ; sinon les retouches du jour reviennent à leur état d'avant. Le repas d'effort et le cheat meal ne se retouchent jamais (`tune.excludeCategories`). Sans retouche activée (`tune.enabled`), sans budget ou sans profil, la passe ne fait rien.

## Affichage

`audit.js` émet un avertissement de semaine `macro-week` par macro en manque (« lipides à 19 % des kcal cette semaine (minimum 20 %) », « glucides à 88 % de la cible cette semaine »…), arrondi vers le bas : un manque ne s'affiche jamais à son seuil. Enrichir le recueil de quelques repas plus gras est permis, très modérément, seulement si les semaines sans cheat meal le justifient.

## Tests

`tests/planner/week-macros.test.mjs` (manque affiché et jamais caché, aucune semaine sous le minimum de protéines, la seconde passe ne retouche ni le cheat meal ni le repas d'effort et respecte le plafond de lignes par jour). Mesures d'acceptation : `docs/hypotheses-et-sources.md`.
