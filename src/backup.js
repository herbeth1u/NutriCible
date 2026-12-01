// src/backup.js — façade de la sauvegarde : le code vit dans src/backup/ (index et ordre des dépendances : src/backup/README.md).
// Aucune logique ici ; les importeurs (store, composants, tests) gardent ce chemin. Réexports nommés : isObj, num et str restent internes à src/backup/.
// ATTENTION : la sauvegarde contient le profil (données personnelles), jamais dans le dépôt. Pour faire évoluer le format : migrations (src/backup/migrations.js).
export { EDIT_KEYS, emptyUser, sanitizeFood, sanitizeMeal, sanitizeProfile, sanitizeUser } from './backup/sanitize.js';
export { DAY_TABLE, FORMAT, MIGRATIONS, RAW_REFERENCE, STORED_KEYS, dropMealContexts, migrate, migrateData, migrateLocal, toActiveCheat, toRawReference } from './backup/migrations.js';
export { APP, backupFileName, parseBackup, serialize } from './backup/file.js';
export { mergeBackup, uid } from './backup/merge.js';
