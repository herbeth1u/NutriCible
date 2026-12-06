// src/sync/file.js — fichier distant `nutricible-sync.json` : sérialisation canonique (un enregistrement par ligne) et lecture avec contrôles de format.
// Entrées : un dictionnaire clé → { t, v } ou { t, x: 1 }, le texte du fichier et `dataFormat` (le FORMAT des données de cette version).
// Sorties : serialize, parse.

import { SYNC_FORMAT } from './config.js';
import { canonical } from './records.js';

const APP = 'nutricible';
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isFormat = (n) => Number.isInteger(n) && n >= 1;

/** Texte du fichier : en-tête, puis un enregistrement par ligne (clés triées, JSON canonique), pour un historique Git lisible. */
export function serialize(records, { dataFormat }) {
  if (!isFormat(dataFormat)) throw new TypeError('serialize : dataFormat = entier ≥ 1');
  const lines = Object.keys(records).sort().map((key) => `${JSON.stringify(key)}: ${canonical(records[key])}`);
  const body = lines.length ? `{\n${lines.join(',\n')}\n}` : '{}';
  return `{\n"app": "${APP}",\n"syncFormat": ${SYNC_FORMAT},\n"dataFormat": ${dataFormat},\n"records": ${body}\n}\n`;
}

const isRecord = (r) => isObj(r) && typeof r.t === 'string' && r.t !== '' && ('v' in r || 'x' in r);
const verdict = (status, records = {}, dataFormat = null, skipped = 0) => ({ status, records, dataFormat, skipped });

/**
 * Lit le fichier distant selon les contrôles de la spécification (§ 6.3). `status` :
 * `invalid` (texte non JSON, `app` différent, `records` absent ou non objet, formats illisibles : erreur `format`, aucune écriture) ;
 * `blocked` (`syncFormat` ou `dataFormat` plus récent que cette version : lecture seule, `records` vide) ;
 * `upgrade` (`dataFormat` plus ancien : le dépôt est à migrer) ; `ok`.
 * Un enregistrement sans `t` texte, ou ni `v` ni `x`, est ignoré et compté dans `skipped` ; les types de clé inconnus sont conservés.
 */
export function parse(text, { dataFormat }) {
  let doc;
  try { doc = JSON.parse(text); } catch { return verdict('invalid'); }
  if (!isObj(doc) || doc.app !== APP || !isFormat(doc.syncFormat)) return verdict('invalid');
  if (doc.syncFormat > SYNC_FORMAT) return verdict('blocked', {}, isFormat(doc.dataFormat) ? doc.dataFormat : null);
  if (!isObj(doc.records) || !isFormat(doc.dataFormat)) return verdict('invalid');
  if (doc.dataFormat > dataFormat) return verdict('blocked', {}, doc.dataFormat);
  const entries = Object.entries(doc.records);
  const valid = entries.filter(([, r]) => isRecord(r));
  return verdict(doc.dataFormat < dataFormat ? 'upgrade' : 'ok', Object.fromEntries(valid), doc.dataFormat, entries.length - valid.length);
}
