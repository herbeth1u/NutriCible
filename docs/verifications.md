# Tests et vérifications avant une pull request

```
npm run validate && npm test
```

Six contrôles du dépôt s'ajoutent aux tests de comportement et tournent avec `npm test` : `tests/repo/structure.test.mjs` (plafonds de taille, absolus : 20 Ko pour `CLAUDE.md`, 30 Ko pour les autres fichiers), `tests/repo/imports.test.mjs` (import de chaque module de `src/`, absence de cycles), `tests/repo/indexes.test.mjs` (index de dossier à jour), `tests/repo/facades.test.mjs` (façades minces), `tests/repo/docs-paths.test.mjs` (chaque chemin cité dans la documentation existe) et `tests/repo/vocabulary.test.mjs` (termes interdits dans le README et les composants). `tests/data/manifest.test.mjs` vérifie le manifeste et les volumes de `data/` ; `tests/data/manifest-errors.test.mjs` déclenche chacune des erreurs de `scripts/validate/manifest.js`, que `npm run validate` applique aussi. Les règles de validation des données (`tests/data/validation.test.mjs`, `privacy.test.mjs`, `tune-config.test.mjs`, `planner-config.test.mjs`, `balance-config.test.mjs`) et les règles alimentaires sur le recueil (`coverage`, `rules-days`, `rules-foods`, `rules-effort`) vivent dans `tests/data/`.

## Tests automatiques

Les tests couvrent :

- le calcul : macros et arrondis à l'unité, conversion cru/cuit, aliments composés et surcharge, densité par catégorie, tags, filtres, cibles avec profils fictifs, export CSV (colonnes, BOM, échappement, valeurs stables) ;
- les plats à manger en plusieurs fois (`tests/data/batch-parts.test.mjs` : `batchParts` validé, résolu à 0 pour un repas perso, une variante ou un cheat meal ; `tests/planner/batch-model.test.mjs` : parts hors `maxPerMeal` et hors variété, `state.batch`, avertissement `batch` ; `tests/planner/batch.test.mjs` : tirage des paquets (500 semaines, plafonds, saison, jours longs, reprise), parts gardées à la régénération et au changement de calories actives, suggestions d'échange, aucun plat en parts hors `planBatches` ; repas fictifs seulement) ;
- le budget de la semaine (`tests/calc/balance.test.mjs` : dépense, demande, surplus, coupe par niveau d'eau, bonus de la veille ; `tests/calc/balance-properties.test.mjs` : les invariants du modèle, dont « somme des budgets = somme des dépenses + non remboursé », sur des semaines tirées au hasard ; `tests/data/balance-config.test.mjs` : validation de `config.cheat`, `config.balance` et `config.activity`) et la semaine type effective (`tests/week.test.mjs` : repli, longueur, aucun, un, deux ou sept cheat meals) ;
- les formats et migrations des données (`tests/format/` : formats 1 à 8, `migration-7.test.mjs` et `migration-8.test.mjs`) ;
- la synchronisation (`tests/sync/` : horloge, projection en enregistrements, propriétés de la fusion, fichier distant, première connexion, mise à niveau d'un fichier distant de l'ancien format, moteur et limiteur, intégration au store, suite de contrat du fournisseur sur un faux serveur ; aucun test n'appelle le réseau) ;
- la retouche des quantités (`tests/tweaks.test.mjs`, `tests/planner/tune-*.test.mjs` : repas du tirage identiques avec et sans retouche pour 30 graines × 4 profils, interrupteur, bornes et plages par type, 5 lignes au plus, aucune retouche sur un jour de cheat meal, sans profil ou une catégorie exclue, déterminisme, indépendance des jours, retrait et rétablissement, remplacement, liste de courses, lecture d'un planning mal formé, garde-fou statistique ; `withQuantities` et `dayTotals` avec `resolved` dans `tests/calc/meal.test.mjs` et `tests/calc/targets.test.mjs`, retouches de « Ma journée » et `itemsFromPlanDay` dans `tests/state.test.mjs`, bloc `planner.tune` dans `tests/data/tune-config.test.mjs`) ;
- le planificateur : règles tenues pour 60 graines et plusieurs profils fictifs (`constraints`, `generate`, `numeric-rules`), créneaux optionnels et seuils sur les calories actives (`optional-slots`, `optional-rules`), jour de cheat meal (`cheat-day`), calories actives d'un jour sans tout retirer (`keep-day`), macros de la semaine (`week-macros`), budgets (`budget`), format du planning et relecture d'un ancien planning (`plan-model`), variété (`variety` : plafond par repas, jamais deux fois le même jour, repas distincts et budget de répétitions, y compris après régénération et changement de calories actives ; `maxPerMeal: 1` = ancien comportement ; avertissements `variety` et `repeat-cap`), reproductibilité, régénération, ajustements de portions et retrait de repas (`adjust`, `regenerate`, `removal` : facteur, conservation, persistance), liste de courses (`shopping`, `usage` : compteurs et « Où est-il ? », `docs/planificateur/liste-de-courses.md`), remplacement d'un repas (`swap-candidates`, `swap-issues` : classement par proximité et poids de la config, recherche, éligibilité, pastilles, remplacement par rang) ;
- les règles alimentaires sur les données (`tests/data/rules-*.test.mjs`, `coverage`, `season-data`).

## Vérifications manuelles

L'interface n'a pas de test automatisé : selon ce que tu modifies, déroule la liste de contrôle du sujet, en local (`python -m http.server`) et avec une console sans erreur.

- `docs/verifications-interface.md` : parcours général de l'interface (profil, filtres, repas, aliments, Planificateur, « Ma journée », synchronisation, retouches des quantités) ;
- `docs/verifications-budget.md` : budget de la semaine, bilan et champ de calories actives ;
- `docs/verifications-ia.md` : amélioration d'un repas ou de tous les repas perso par une IA.
