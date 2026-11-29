// src/backup/file.js — fichier de sauvegarde : écriture JSON, nom de fichier, lecture et contrôle d'un fichier importé.
// Entrées : les données utilisateur à écrire, ou le texte d'un fichier à lire.
// Sorties : APP, serialize, backupFileName, parseBackup.
// ATTENTION : la sauvegarde contient le profil (données personnelles). Elle ne doit jamais être déposée dans le dépôt
// (le .gitignore exclut les fichiers nutricible-sauvegarde*.json).

import { FORMAT, migrate } from './migrations.js';
import { isObj, sanitizeUser, str } from './sanitize.js';

export const APP = 'NutriCible';

export function serialize(user, now = new Date()) {
  return JSON.stringify({ app: APP, format: FORMAT, exportedAt: now.toISOString(), data: user }, null, 2);
}

export function backupFileName(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `nutricible-sauvegarde-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}

/** @returns {{ok:true, data:object, exportedAt:string|null}|{ok:false, error:string}} */
export function parseBackup(text) {
  let file;
  try { file = JSON.parse(text); } catch { return { ok: false, error: "Ce fichier n'est pas un JSON valide." }; }
  if (!isObj(file) || file.app !== APP) return { ok: false, error: "Ce fichier n'est pas une sauvegarde NutriCible." };
  if (typeof file.format === 'number' && file.format > FORMAT) return { ok: false, error: 'Cette sauvegarde vient d\'une version plus récente de NutriCible.' };
  return { ok: true, data: sanitizeUser(migrate(file)), exportedAt: str(file.exportedAt) || null };
}
