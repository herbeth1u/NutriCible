# Procédures : comment faire…

Ajouts et réglages courants. Après chaque modification des données : `npm run validate && npm test`. Les règles de rangement des volumes (ordre, taille, nouveau volume) sont dans `docs/organisation-du-code.md`, section « Volumes de données ».

## Données

**Ajouter un repas** : une ligne **à la fin du dernier volume de sa catégorie** dans `data/meals/` (le volume est déclaré dans `data/manifest.json` ; au-delà de 12 Ko, ouvrir le volume suivant ; identifiant slug unique, nom unique, catégorie de `config.json`, couples `[id, g]` avec des aliments existants, `prep` et `variant` non vides). Pas de total. Respecter les règles alimentaires : pas d'huile d'olive au déjeuner (salades froides, concombre au centre), légumineuses au moins `minLegumeMeals` fois par semaine (config), fibres limitées avant une grosse sortie (petit-déjeuner dès `planner.activity.longFrom` kcal actives), abats limités (tag « Abats », cuisson à cœur), cacao sucré en récupération et cacao non sucré en repas, aucun aliment exclu (olives, huiles de noix ou de colza, framboises, vinaigre, herbes, légumes d'hiver non listés). Puis `npm run validate && npm test`. Les tests qui fixent un résultat tiré (semaine de graine 14, tableaux de substitution, compteurs) lisent `referenceWorld()` de `tests/helpers.mjs` : un recueil figé de 199 repas, donc un repas ajouté ne les casse pas (ne pas l'ajouter à `REFERENCE_MEAL_IDS`).

**Donner une fenêtre de saison à un aliment** : renseigner `season` puis `months` dans le volume de son type de `data/foods/` (ex. `"season":"ete","months":[3,4,5,6,7,8,9]`), puis `npm run validate && npm test` ; `tests/data/season-data.test.mjs` fige les fenêtres validées et vérifie qu'aucun repas n'a de fenêtre commune vide.

**Ajouter un aliment** : dans le volume de son type de `data/foods/` (valeurs d'étiquette en priorité, sinon Ciqual avec `estimated: true`). Un nom sans virgule, un type existant. Si l'écart kcal/macros dépasse 15 %, un avertissement non bloquant s'affiche (`ignoreKcalWarning: true` si l'écart est normal). Ajouter aussi `court` juste après `name` : la forme courte de l'aliment dans un nom de repas, plusieurs formes séparées par `|`, la première étant celle que les noms de variantes écrivent (`docs/variantes.md`) ; `npm run validate` refuse deux aliments de même forme canonique.

**Règle permanente : tout aliment ajouté s'accompagne d'au moins trois repas qui l'utilisent, dont au moins un repas multi-aliments** (trois aliments au moins), écrits dans la même PR (« Ajouter un repas » ci-dessus). Sans eux, `tests/data/coverage.test.mjs` échoue : seuls les 102 aliments antérieurs à la règle en sont exemptés.

**Ajouter un plat en plusieurs fois** : un repas ordinaire du recueil (« Ajouter un repas ») dont les lignes `items` et `internal` sont les quantités **d'une seule part** (la recette entière divisée par `batchParts`), avec `batchParts` (2 à 6). Lister chaque ingrédient en ligne individuelle pour que le planificateur puisse retoucher les aliments (un ingrédient interne garde sa quantité) ; écrire la recette entière, avec ses quantités totales, dans `prep`, en commençant par une phrase « … pour N repas : … Ce repas = 1/N. ». Poids de référence des aliments (cru pour les légumes et les viandes). Recalculer les kcal avec `resolveMeal` : la densité du créneau ne doit pas passer le seuil voulu. La saison du plat vient de ses aliments : hors saison, ses parts ne sont pas tirées. Modèle d'un plat de ce type : les quiches au poulet (`data/meals/diner-4.json`, `diner-5.json`).

**Ajouter une catégorie ou un tag** : l'ajouter dans `data/config.json` (une catégorie demande aussi des seuils de densité), **garder exactement la même orthographe** partout (l'export Notion en dépend), puis ajouter au moins un repas qui l'utilise (un test le vérifie).

Une nouvelle catégorie demande aussi un premier volume `data/meals/<catégorie>-1.json` (un volume par catégorie), déclaré dans `data/manifest.json` (voir `docs/organisation-du-code.md`, section « Volumes de données »).

## Réglages

**Régler le planificateur** : tout est dans `config.planner` (`activity` = seuils sur les calories actives d'un jour : effort, récupération, grosse sortie, repas conséquent ; `optionalLast` = marge `tol` et ordre de décision `priority` des créneaux optionnels ; `rules.minLegumeMeals` = nombre minimal de repas à légumineuses dans la semaine (entier ≥ 0) ; `batch` = plats en plusieurs fois : `weekChance` (probabilité, entre 0 et 1, qu'une tentative de paquet réussisse) et `maxPerWeek` (nombre de tentatives par semaine, 0 les désactive) ; règles, nombre de tirages, pas de 0,01 du facteur de portion, `keep` = bornes du facteur au-delà desquelles un jour est tiré de nouveau (`setDayActive`), `adjust` = plages des curseurs d'ajustement de la semaine et du jour et leur pas, distinct de `step`, pondération du score, `swap` = nombre de suggestions (`limit`) et de résultats de recherche (`searchLimit`) du remplacement d'un repas, et poids (`weights` : kcal, protéines, glucides) de la distance, et `tune` = retouche des quantités : `enabled`, `maxTweaks`, `maxIterations`, `bounds` et `major` (rapports absolus permis et seuil du jaune), `excludeCategories`, `weights` du coût (kcal, protéines, glucides, lipides, fibres, régularisation) et `types` (`min`, `max` et `step` par type d'aliment, toujours compris dans `bounds` ; ne pas changer les poids ni les plages sans nouvelle mesure)). Le budget kcal des jours ne se règle pas ici : `config.cheat`, `config.balance` (coupe, bonus de la veille) et `config.activity` (maximum, pas), voir `docs/budget-de-la-semaine.md`. `npm run validate` vérifie les références.

**Changer un seuil ou un coefficient** : uniquement dans `config.json`, jamais en dur dans le code.

**Ajouter un champ de profil** : jamais de valeur par défaut personnelle ; migration dans `src/store/format/migrations.js` si le format des données change (procédure ci-dessous).

**Faire évoluer le format des données utilisateur** (invariant n° 10) : incrémenter `FORMAT` et ajouter `MIGRATIONS[n]` (n → n+1) dans `src/store/format/migrations.js` ; elle s'applique aux données du stockage local (`migrateLocal`) **et** au fichier distant de la synchronisation, par le même mécanisme (`docs/synchronisation.md`, « Faire évoluer le format »). Ajouter un test dans `tests/format/` et un test sur un fichier distant de l'ancien format (`tests/sync/upgrade.test.mjs`) ; mettre à jour `docs/modele-de-donnees.md`.

## Conventions

Les conventions de langue, de commit et de workflows sont dans `CLAUDE.md`.

- Affichage arrondi à l'unité (kcal et macros) ; calculs internes jamais arrondis. Les condiments négligeables (sel, poivre, épices, moutarde à l'ancienne, jus de citron) ne sont pas comptés : les mentionner dans la préparation.
- Typographie française (virgule décimale, espaces insécables dans les nombres) via les fonctions de formatage de `src/calc/format.js`.
- Accessibilité : contrastes, navigation au clavier, jamais la couleur seule (toujours l'emoji ou le libellé pour la densité).
