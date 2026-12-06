# src/store/format/

Modèle des données utilisateur : relecture sûre (assainissement) et migrations du format. Ces modules servent à lire le stockage du navigateur, la mise à niveau d'un dépôt synchronisé et la synchronisation ; il n'y a plus d'export ni d'import de fichier. Pas de façade : les importeurs (store, composants, tests) importent le module voulu directement. Les données utilisateur contiennent le profil (données personnelles) : jamais dans le dépôt.

- `sanitize.js` : modèle vide des données utilisateur et relecture sûre (clés connues, bons types). Exports : `emptyUser`, `EDIT_KEYS`, `sanitizeProfile`, `sanitizeMeal`, `sanitizeFood`, `sanitizeUser` ; `isObj`, `num` et `str` servent à `migrations.js`.
- `migrations.js` : format courant et migrations successives (n → n+1), migration du stockage local. Exports : `FORMAT`, `MIGRATIONS`, `RAW_REFERENCE`, `DAY_TABLE`, `toRawReference`, `dropMealContexts`, `toActiveCheat`, `migrateData`, `migrate`, `STORED_KEYS`, `migrateLocal`.

## Ordre des dépendances

Un module n'importe que ceux qui le précèdent ; aucun cycle (`tests/repo/imports.test.mjs`).

1. `sanitize` ← `../../calc.js`, `../../day.js`, `../../planner.js`, `../../season.js`, `../../week.js` ;
2. `migrations` ← `sanitize`.

Pour faire évoluer le format : incrémenter `FORMAT` et ajouter la migration dans `migrations.js` (invariant n° 10 de `CLAUDE.md`), avec sa fixture sous `tests/format/`.
