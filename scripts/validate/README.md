# scripts/validate/

Contrôles de `data/`, un fichier par sujet. `scripts/validate-data.mjs` est le lanceur (`npm run validate`) : il exporte `validateData` et `loadData`, que les tests importent, et appelle les contrôles dans l'ordre ci-dessous. Les messages d'erreur ne changent pas d'un lot à l'autre : les tests les cherchent par expression régulière.

- `values.js` : prédicats et constantes partagés. Exports : `MACROS`, `STORED_TOTAL_KEYS`, `REMOVED_MEAL_KEYS`, `SLUG`, `isNum`, `isObj`, `dup`.
- `privacy.js` : `schemaVersion` de chaque bloc et champs de profil interdits (règle n° 1). Export : `checkPrivacy`.
- `config.js` : listes de `config.json` (catégories, tags, types d'aliment, journées types, sorties). Export : `checkConfig`, qui rend ces listes.
- `balance-config.js` : blocs `cheat`, `balance`, `activity` et `calc.fatPerKg` (budget de la semaine, raccourcis de calories actives). Export : `checkBalanceConfig`.
- `foods.js` : ingrédients internes et aliments. Export : `checkFoods`, qui rend les identifiants d'aliments et d'ingrédients internes.
- `meals.js` : repas du recueil. Export : `checkMeals`.
- `days.js` : journées types et semaine type. Export : `checkDays`.
- `planner-config.js` : `config.planner`, structure du tirage (seuils d'activité, règles dures, variété, créneaux optionnels, tentatives). Export : `checkPlannerConfig`.
- `planner-tuning.js` : `config.planner`, réglages numériques (ajustements, remplacement d'un repas, seuils, retouche des quantités). Export : `checkPlannerTuning`.
- `manifest.js` : `data/manifest.json` (fichiers listés, rangement des volumes, identifiants, 12 Ko au plus, noms). Exports : `validateManifest` (pur), `readDataFiles`, `validateManifestAt`, `VOLUME_MAX`.

## Ordre des dépendances

Chaque contrôle importe `values.js` et, pour `foods.js`, `src/calc.js` et `src/season.js` ; aucun ne s'importe entre eux, et aucun n'importe le lanceur (`tests/repo/imports.test.mjs` détecte les cycles).

1. `privacy`, puis `config` et `balance-config` (indépendants) ; `foods` ← listes de `config` ; `meals` ← listes de `config`, identifiants de `foods` ; `days` ← types de journée de `config`, identifiants de `meals`.
2. `planner-config` et `planner-tuning` ← listes de `config`, identifiants de `foods`, repas de `meals`.
3. `manifest` à part : il lit `data/` sur le disque, après le chargement, et ajoute ses erreurs à celles de `validateData`.

Ajouter une règle : la placer dans le fichier de son sujet, avec son test dans `tests/data/` (une erreur déclenchée, un cas valide). Un fichier qui dépasse 12 Ko se coupe par sujet, voir `docs/organisation-du-code.md`.
