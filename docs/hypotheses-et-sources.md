# Hypothèses nutritionnelles, mesures d'acceptation et sources

Les choix de nutrition derrière le budget de la semaine (`docs/budget-de-la-semaine.md`) et le choix des repas par seuils (`docs/planificateur/creneaux-et-seuils.md`), avec ce qui a été mesuré et les sources. Un nouveau réglage de ces valeurs se mesure d'abord (méthode en bas de page).

## Hypothèses retenues

- **Pas de jour de récupération ni de bonus le lendemain d'une grosse activité** : l'effet de l'effort sur la dépense de repos du lendemain est de l'ordre de +21 kcal, non significatif.
- **Pas de charge de glucides la veille** : les doses de charge (10 à 12 g/kg) concernent des compétitions de plus de 90 minutes ; aucune dose n'est établie pour l'entraînement. Le bonus de la veille (+25 à +63 g de glucides pour 1 000 à 2 500 kcal actives) est un complément facultatif et réglable (`balance.eveBonus`), pas une charge.
- **Repas de récupération glucides + protéines** : quand moins de 4 h séparent de la séance suivante, l'ISSN (2017) préconise 1,2 g/kg/h de glucides, ou 0,8 g/kg/h avec 0,2 à 0,4 g/kg/h de protéines ; Burke et coll. (2017) situent l'optimum à environ 1 g/kg de glucides dans les 4 premières heures, puis le total quotidien compte plus que le moment. Pour les protéines, la prise efficace est de 0,25 g/kg (20 à 40 g). Avec une seule activité par jour, il n'y a pas d'urgence : d'où la cible modeste de 10 % des calories actives en glucides (`planner.activity.recovery.carbShare`), le reste étant rattrapé aux autres repas.
- **Pas de renfort du dîner** : la caséine avant le sommeil (au moins 40 g selon Trommelen et van Loon, 2016) est documentée surtout après la musculation ; les dîners du recueil apportent déjà 0,57 à 0,72 g/kg de protéines. Aucune étude ne donne d'effet propre des glucides du dîner.
- **Pas de règle de fibres la veille d'une grosse activité**, ni de sélection particulière un jour coupé : mesurées inutiles. Le facteur de portion et les retouches absorbent la coupe.

## Mesures du prototype (160 semaines : 4 profils fictifs × 40 graines)

| Constat | Valeur mesurée |
| --- | --- |
| Surplus non remboursé, semaines types avec 0 à 1 cheat meal, plafond de coupe de 20 % comme de 15 % | 0 kcal |
| Protéines sous le minimum | 0 % des jours et des semaines ; 41 % des jours longs au-dessus du maximum |
| Glucides | 91 % de la cible les jours longs ; 19 % des semaines sous 90 % de la cible hebdomadaire |
| Lipides, cheat meal compris | 21,8 à 24,5 % des kcal ; 0 à 5 % des semaines sous 20 % ; environ 18 % sans cheat meal |
| Fibres | 107 à 146 % de la cible |
| Retouches : 5 lignes par jour, repas de récupération retouchable | glucides et protéines légèrement meilleurs, sans coût |
| Retouches : 8 lignes, poids des lipides ×2 | lipides à 21,7 % des kcal mais 44 % des semaines sous 90 % de glucides : rejeté (l'énergie du jour est fixée, un gramme de lipides se paie en glucides) |

## Critères d'acceptation de la sélection par seuils

Mesurés sur les mêmes 160 semaines, avec le recueil réel (`world()` de `tests/helpers.mjs`).

| Critère | Cible |
| --- | --- |
| Avertissements d'écart au budget, du plafond de saumon | 0 |
| Petit-déjeuner d'un jour long à 6 g de fibres au plus | 100 % |
| Repas d'effort entre 0,35 et 0,9 × calories actives | au moins 74 % |
| Repas d'effort de plus de 450 kcal un jour de faible activité | 0 % |
| Jours dont les fibres atteignent 90 % de la cible | au moins 99 % |
| Protéines du jour long dans la fourchette | au moins 67 % |
| Semaines sous le minimum de protéines | 0 |
| Semaines avec glucides à 90 % ou plus | au moins 80 % |
| Manque de macro restant sur la semaine | toujours affiché (`macro-week`) |

Les réglages `planner.activity.longFrom` et `bigMealMinKcal` ont été mesurés avec une grosse activité à 1 500 kcal actives. Les écarts constatés à la livraison (repas d'effort dans la bande, protéines du jour long) sont notés dans les PR de livraison.

## Sources

- [ISSN, moment des apports (Kerksick et coll., 2017)](https://jissn.biomedcentral.com/articles/10.1186/s12970-017-0189-4)
- [ISSN, protéines et exercice (Jäger et coll., 2017)](https://pubmed.ncbi.nlm.nih.gov/28642676/)
- [Burke, van Loon, Hawley, resynthèse du glycogène après l'exercice (2017)](https://researchonline.ljmu.ac.uk/id/eprint/7753/)
- [Trommelen et van Loon, protéines avant le sommeil (2016)](https://pmc.ncbi.nlm.nih.gov/articles/PMC5188418)
