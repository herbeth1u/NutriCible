# Procédures : comment faire…

Ajouts et réglages courants. Après chaque modification des données : `npm run validate && npm test`. Les règles de rangement des volumes (ordre, taille, nouveau volume) sont dans `docs/organisation-du-code.md`, section « Volumes de données ».

## Données

**Ajouter un repas** : une ligne **à la fin du dernier volume de sa catégorie** dans `data/meals/` (le volume est déclaré dans `data/manifest.json` ; au-delà de 12 Ko, ouvrir le volume suivant ; identifiant slug unique, nom unique, catégorie et contextes de `config.json`, couples `[id, g]` avec des aliments existants, `prep` et `variant` non vides). Pas de total. Respecter les règles alimentaires : pas d'huile d'olive au déjeuner (salades froides, concombre au centre), légumineuses au moins `minLegumeMeals` fois par semaine (config), fibres limitées avant une grosse sortie (petit-déjeuner dès `planner.activity.longFrom` kcal actives), abats limités (tag « Abats », cuisson à cœur), lait + cacao sucré uniquement dès `planner.rules.milkCocoa.fromActive` kcal actives, cacao sucré en récupération et cacao non sucré en repas, aucun aliment exclu (olives, huiles de noix ou de colza, framboises, vinaigre, herbes, légumes d'hiver non listés). Puis `npm run validate && npm test`.

**Donner une fenêtre de saison à un aliment** : renseigner `season` puis `months` dans le volume de son type de `data/foods/` (ex. `"season":"ete","months":[3,4,5,6,7,8,9]`), puis `npm run validate && npm test` ; `tests/data/season-data.test.mjs` fige les fenêtres validées et vérifie qu'aucun repas n'a de fenêtre commune vide.

**Ajouter un aliment** : dans le volume de son type de `data/foods/` (valeurs d'étiquette en priorité, sinon Ciqual avec `estimated: true`). Un nom sans virgule, un type existant. Si l'écart kcal/macros dépasse 15 %, un avertissement non bloquant s'affiche (`ignoreKcalWarning: true` si l'écart est normal).

**Ajouter un contexte, une catégorie ou un tag** : l'ajouter dans `data/config.json` (une catégorie demande aussi des seuils de densité), **garder exactement la même orthographe** partout (l'export Notion en dépend), puis ajouter au moins un repas qui l'utilise (un test le vérifie).

Une nouvelle catégorie de repas demande aussi un premier volume `data/meals/<catégorie>-1.json`, déclaré dans `data/manifest.json` (voir `docs/organisation-du-code.md`, section « Volumes de données »).

## Réglages

**Régler le planificateur** : tout est dans `config.planner` (créneaux par type de journée, `optional` = créneaux optionnels par type de sortie (`all` ou liste de sorties) et `optionalLast` = marge `tol` et ordre de décision `priority`, `rules.minLegumeMeals` = nombre minimal de repas à légumineuses dans la semaine (entier ≥ 0), contextes acceptés en cascade du plus au moins adapté, types de journée fixes, règles, nombre de tirages, plancher de 90 %, pas de 0,01 du facteur de portion, `adjust` = plages des curseurs d'ajustement de la semaine et du jour et leur pas, distinct de `step`, pondération du score, `swap` = nombre de suggestions (`limit`) et de résultats de recherche (`searchLimit`) du remplacement d'un repas, et poids (`weights` : kcal, protéines, glucides) de la distance, et `tune` = retouche des quantités : `enabled`, `maxTweaks`, `maxIterations`, `bounds` et `major` (rapports absolus permis et seuil du jaune), `excludeCategories`, `weights` du coût (kcal, protéines, glucides, lipides, fibres, régularisation) et `types` (`min`, `max` et `step` par type d'aliment, toujours compris dans `bounds` ; ne pas changer les poids ni les plages sans nouvelle mesure)). Un nouveau type de journée demande ses contextes dans `planner.contexts` et **une journée type** (une seule) dans `data/days.json`. `npm run validate` vérifie les références.

**Changer un seuil ou un coefficient** : uniquement dans `config.json`, jamais en dur dans le code.

**Ajouter un champ de profil** : jamais de valeur par défaut personnelle ; migration dans `src/backup/migrations.js` si le format de sauvegarde change.

## Conventions

Les conventions de langue, de commit et de workflows sont dans `CLAUDE.md`.

- Affichage arrondi à l'unité (kcal et macros) ; calculs internes jamais arrondis. Les condiments négligeables (sel, poivre, épices, moutarde à l'ancienne, jus de citron) ne sont pas comptés : les mentionner dans la préparation.
- Typographie française (virgule décimale, espaces insécables dans les nombres) via les fonctions de formatage de `src/calc/format.js`.
- Accessibilité : contrastes, navigation au clavier, jamais la couleur seule (toujours l'emoji ou le libellé pour la densité).
