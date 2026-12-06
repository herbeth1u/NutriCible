// src/sync/upgrade.js — mise à niveau d'un dépôt resté dans un ancien format de données (§ 6.3) : état reconstruit, migré, reprojeté, horodaté.
// Entrées : le dictionnaire des enregistrements distants (clé → { t, v } ou { t, x: 1 }), les formats de départ et d'arrivée, `migrate(user, from, to)` (injecté) et l'horloge de hlc.js.
// Sorties : upgradeRemote → { records, changed, dataFormat } ; fonction pure : aucun accès au store, au réseau ni au stockage.

import { liveValues } from './merge.js';
import { fingerprint, fromRecords, isDeletable, toRecords } from './records.js';

const maxT = (records) => Object.values(records).reduce((m, r) => (r.t > m ? r.t : m), '');

/**
 * Amène les enregistrements d'un fichier distant de `fromFormat` à `toFormat` : l'état est reconstruit des enregistrements vivants, passé dans `migrate`,
 * puis reprojeté. Seuls les enregistrements dont l'empreinte change reçoivent un nouvel horodatage (supérieur à tout ce que le fichier contient) ; une clé que la
 * migration fait disparaître devient une pierre tombale ; les pierres tombales, les clés de type inconnu et les valeurs que la projection ne reprend pas
 * (invalides) restent telles quelles. `changed` : les clés réécrites, triées. Ne modifie pas `records` ; l'appelant écrit le fichier avec `dataFormat: toFormat`.
 */
export function upgradeRemote({ records, fromFormat, toFormat, migrate, clock }) {
  if (!Number.isInteger(fromFormat) || !Number.isInteger(toFormat) || fromFormat >= toFormat) throw new RangeError('upgradeRemote : fromFormat doit précéder toFormat');
  const user = fromRecords(liveValues(records));
  const before = toRecords(user);
  const after = toRecords(migrate(structuredClone(user), fromFormat, toFormat));
  clock.recv(maxT(records));
  const out = { ...records };
  const changed = [];
  for (const key of [...new Set([...before.keys(), ...after.keys()])].sort()) {
    if (after.has(key)) {
      if (before.has(key) && fingerprint(before.get(key)) === fingerprint(after.get(key))) continue;
      out[key] = { t: clock.tick(), v: after.get(key) };
    } else if (isDeletable(key)) out[key] = { t: clock.tick(), x: 1 };
    else continue;
    changed.push(key);
  }
  return { records: out, changed, dataFormat: toFormat };
}
