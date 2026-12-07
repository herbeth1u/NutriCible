# scripts/validate/

Contrôles de `data/`, un fichier par sujet. `scripts/validate-data.mjs` est le lanceur (`npm run validate`) : il exporte `validateData` et `loadData`, que les tests importent, et appelle les contrôles dans l'ordre ci-dessous. Les messages d'erreur ne changent pas d'une version à l'autre : les tests les cherchent par expression régulière.

- `values.js` : prédicats et constantes partagés. Exports : `MACROS`, `STORED_TOTAL_KEYS`, `REMOVED_MEAL_KEYS` (clés retirées des repas, refusées), `SLUG`, `isNum`, `isObj`, `dup`, `fold` (minuscules, accents et ’ retirés).
- `privacy.js` : `schemaVersion` de chaque bloc et champs de profil interdits (règle n° 1). Export : `checkPrivacy`.
- `config.js` : listes de `config.json` (catégories, tags, types d'aliment, saisons) et seuils de densité. Export : `checkConfig`, qui rend ces listes.
- `balance-config.js` : blocs `cheat`, `balance`, `activity` et `calc.fatPerKg` (budget de la semaine, maximum et pas des calories actives). Export : `checkBalanceConfig`.
- `variants-config.js` : bloc `variants` de `config.json` (longueur maximale d'un nom de variante, qualificatifs de cuisson), obligatoire. Export : `checkVariantsConfig`.
- `ai-config.js` : bloc `ai` de `config.json` (version du format, limites de la réponse d'une IA, tolérance des quantités, indice de chaque tag manuel), obligatoire. Export : `checkAiConfig`.
- `foods.js` : ingrédients internes et aliments (dont le champ facultatif `court`, formes d'écriture d'un aliment dans un nom de variante). Export : `checkFoods`, qui rend les identifiants d'aliments et d'ingrédients internes.
- `meals.js` : repas du recueil. Export : `checkMeals`.
- `days.js` : semaine type (7 jours `{ label, active, cheat }`). Export : `checkDays`.
- `planner-config.js` : `config.planner`, structure du tirage (seuils d'activité, règles dures, variété, créneaux optionnels, tentatives). Export : `checkPlannerConfig`.
- `planner-tuning.js` : `config.planner`, réglages numériques (ajustements, remplacement d'un repas, seuils, retouche des quantités). Export : `checkPlannerTuning`.
- `manifest.js` : `data/manifest.json` (fichiers listés, rangement des volumes, identifiants, 15 Ko au plus, noms). Exports : `validateManifest` (pur), `readDataFiles`, `validateManifestAt`, `VOLUME_MAX`.

## Ordre des dépendances

Chaque contrôle importe `values.js` (qui lit `src/calc.js` pour `fold`) et, pour `foods.js`, `src/calc.js` et `src/season.js` ; aucun ne s'importe entre eux, et aucun n'importe le lanceur (`tests/repo/imports.test.mjs` détecte les cycles).

1. `privacy`, puis `config`, `balance-config`, `variants-config` et `ai-config` (indépendants) ; `foods` ← listes de `config` ; `meals` ← listes de `config`, identifiants de `foods` ; `days` ← `activity.max` de `config`.
2. `planner-config` et `planner-tuning` ← listes de `config`, identifiants de `foods`, repas de `meals`.
3. `manifest` à part : il lit `data/` sur le disque, après le chargement, et ajoute ses erreurs à celles de `validateData`.

Ajouter une règle : la placer dans le fichier de son sujet, avec son test dans `tests/data/` (une erreur déclenchée, un cas valide). Un fichier qui dépasse 12 Ko se coupe par sujet, voir `docs/organisation-du-code.md`.
