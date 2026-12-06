// tests/format/files.mjs — fichiers de test des formats antérieurs : écriture d'un fichier au format courant, lecture (migration puis assainissement).
// Remplace l'ancien import de fichier : ce n'est plus du code de l'appli, seulement un moyen de fabriquer et de relire des données de format 1 à 8.
// Sorties : APP, toFile, fromFile.
import { FORMAT, migrate } from '../../src/store/format/migrations.js';
import { sanitizeUser } from '../../src/store/format/sanitize.js';

export const APP = 'NutriCible';

/** Fichier JSON des données utilisateur au format courant. */
export const toFile = (user, now = new Date()) => JSON.stringify({ app: APP, format: FORMAT, exportedAt: now.toISOString(), data: user }, null, 2);

/** Lit un fichier de n'importe quel format : migration puis assainissement. @returns {{ok:true, data:object}|{ok:false, error:string}} */
export function fromFile(text) {
  let file;
  try { file = JSON.parse(text); } catch { return { ok: false, error: "Ce fichier n'est pas un JSON valide." }; }
  if (file === null || typeof file !== 'object' || Array.isArray(file) || file.app !== APP) return { ok: false, error: "Ce fichier n'est pas un fichier NutriCible." };
  return { ok: true, data: sanitizeUser(migrate(file)) };
}
