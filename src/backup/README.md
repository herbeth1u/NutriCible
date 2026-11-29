# src/backup/

Sauvegarde et restauration JSON des données de l'utilisateur, avec migrations de format. `src/backup.js` est la façade : elle réexporte les noms publics, et les importeurs (store, composants, tests) gardent ce chemin. Les sous-modules s'importent directement entre eux, jamais via la façade. La sauvegarde contient le profil (données personnelles) : jamais dans le dépôt. Format et migrations : `docs/sauvegarde.md`.

- `sanitize.js` : modèle vide des données utilisateur et relecture sûre (clés connues, bons types). Exports : `emptyUser`, `EDIT_KEYS`, `sanitizeProfile`, `sanitizeMeal`, `sanitizeFood`, `sanitizeUser` ; `isObj`, `num` et `str` servent aux autres modules du dossier.
- `migrations.js` : format courant et migrations successives (n → n+1), migration du stockage local. Exports : `FORMAT`, `MIGRATIONS`, `RAW_REFERENCE`, `toRawReference`, `migrateData`, `migrate`, `STORED_KEYS`, `migrateLocal`.
- `file.js` : écriture et lecture du fichier de sauvegarde. Exports : `APP`, `serialize`, `backupFileName`, `parseBackup`.
- `merge.js` : fusion d'une sauvegarde dans les données courantes. Exports : `uid`, `mergeBackup`.

## Ordre des dépendances

Un module n'importe que ceux qui le précèdent ; aucun cycle (`tests/repo/imports.test.mjs`).

1. `sanitize` ← `../calc.js`, `../day.js`, `../planner.js`, `../season.js`, `../week.js` ;
2. `migrations` ← `sanitize` ; `merge` ← `../calc.js` ;
3. `file` ← `migrations`, `sanitize`.

Pour faire évoluer le format : incrémenter `FORMAT` et ajouter la migration dans `migrations.js` (invariant n° 10 de `CLAUDE.md`). Seuls les noms listés dans la façade sont publics ; `isObj`, `num` et `str` restent internes.
