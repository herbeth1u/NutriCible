// tests/sync/upgrade-fixtures.mjs — contenus des sauvegardes des formats 1 à 7 (mêmes formes que tests/backup/migration-8.test.mjs), en sauvegarde JSON et en enregistrements d'un dépôt (ce fichier n'est pas un test).
import { APP } from '../../src/backup.js';
import { toRecords } from '../../src/sync/records.js';
import { meal } from '../backup/fixtures.mjs';
import { FICTIVE } from '../helpers.mjs';
import { NOW, REMOTE, rec } from './connect-helpers.mjs';

const WEEK7 = ['j-repos', 'j-courte', 'j-moyenne', 'j-longue', 'j-dimanche', 'j-veille-longue', 'j-cheat'];
const profile7 = (long) => ({ sex: FICTIVE.sex, age: FICTIVE.age, heightCm: FICTIVE.heightCm, weightKg: FICTIVE.weightKg, weightMinKg: null, weightMaxKg: null, restingKcal: null, longActiveKcal: long });
const day7 = (dayType, tweaks = true) => ({ dayType, global: 1.15, items: [{ meal: 'col-fb-noix-miel', base: 1 }, { meal: 'perso-m1', base: 0.75, own: 1.5, ...(tweaks ? { tweaks: [[0, 'riz-complet', 260]] } : {}) }] });
const plan7 = (types, tweaks = true) => ({ v: 1, seed: 42, adjust: 0.95, days: types.map((dayType, i) => ({ label: `J${i + 1}`, dayType, seed: 10 + i, adjust: 1.1, meals: [['Dîner', 'perso-m1']], removed: [], ...(tweaks ? { tweaks: [['Dîner', 'perso-m1', 0, 'riz-complet', 260]] } : {}) })) });
export const ricemeal = (id) => meal(id, `Repas ${id}`, [['riz-complet', 260], ['banane', 100]]);
/** Sauvegarde d'un format donné : le contenu de chaque format 1 à 7 (§ 6.3 : champs absents des plus anciens). */
export const DATA = (f) => ({
  profile: profile7(f >= 3 ? 1800 : null),
  meals: [ricemeal('perso-m1'), ricemeal('perso-m2')],
  foods: [],
  foodEdits: f >= 1 ? { 'riz-complet': { per100: { kcal: 130, protein: 2.7, carbs: 28, fat: 0.3, fiber: 0.4 } } } : {},
  deletedFoods: ['kiwi'],
  replacements: { 'perso-m1': { banane: 'pomme' } },
  ...(f >= 2 ? { day: day7('moyenne', f >= 4), plan: plan7(['courte', 'cheat'], f >= 4) } : { day: null, plan: null }),
  week: f >= 3 ? WEEK7 : null,
});
export const backup = (f) => JSON.stringify({ app: APP, format: f, exportedAt: '2026-11-29T10:00:00.000Z', data: DATA(f) });
/** Enregistrements d'un dépôt de format `f` : la projection brute des données de ce format, horodatées par un autre appareil. */
export function remoteOf(f) {
  const proj = toRecords({ ...DATA(f) });
  return Object.fromEntries([...proj].map(([k, v], i) => [k, rec(NOW - 100_000 + i, REMOTE, v)]));
}
