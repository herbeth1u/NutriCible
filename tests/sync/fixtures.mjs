// tests/sync/fixtures.mjs — profils FICTIFS du § 4.2 des spécifications de synchronisation et état utilisateur riche (ce fichier n'est pas un test).
import { sanitizeUser } from '../../src/store/format/sanitize.js';
import { mulberry32 } from '../../src/planner/rng.js';
import { FICTIVE } from '../helpers.mjs';

/** § 4.2 : repas perso, aliments perso, enregistrements attendus (74 de base : 30 aliments masqués, 20 repas à 2 remplacements, 4 singletons). */
export const SIZES = [
  { meals: 0, foods: 0, records: 74 },
  { meals: 10, foods: 5, records: 89 },
  { meals: 150, foods: 80, records: 304 },
  { meals: 600, foods: 300, records: 974 },
];

const CATEGORIES = ['Petit-déjeuner', 'Déjeuner', 'Dîner', 'Collation'];
const ts = (i) => (1_700_000_000_000 + i * 60_000).toString(36); // identifiants chronologiques `prefix-<horodatage base 36><aléa>`

/** Aliment et repas fictifs, déjà sous la forme que renvoie `sanitizeUser`. */
const foodOf = (i, rnd) => ({ id: `aliment-${ts(i)}${rnd().toString(36).slice(2, 6)}`, name: `Aliment fictif ${i}`, type: 'Légumes', state: 'tel quel', unit: 'g', per100: { kcal: 20 + (i % 80), protein: 1.5, carbs: 3.2, fat: 0.4, fiber: 2.1 }, estimated: false });
const mealOf = (i, rnd, foodIds) => ({
  id: `repas-${ts(i)}${rnd().toString(36).slice(2, 6)}`, name: `Repas fictif numéro ${i}`, category: CATEGORIES[i % CATEGORIES.length], tags: ['rapide', 'sans cuisson'],
  time: 10 + (i % 30), notes: 'Note fictive pour le test.', prep: 'Couper, assaisonner, servir.', variant: '',
  items: foodIds.map((id, j) => [id, 80 + 20 * ((i + j) % 6)]), internal: [],
});

/** Profil fictif du § 4.2 : profil renseigné (FICTIVE), 30 aliments du recueil masqués, 20 repas du recueil à 2 remplacements, `meals` repas et `foods` aliments perso. */
export function fictiveUser(meals, foods, seed = 7) {
  const rnd = mulberry32(seed);
  const pad = (n) => String(n).padStart(2, '0');
  const mine = Array.from({ length: foods }, (_, i) => foodOf(i, rnd));
  const pool = ['aliment-recueil-01', 'aliment-recueil-02', 'aliment-recueil-03', ...mine.slice(0, 5).map((f) => f.id)];
  return sanitizeUser({
    profile: FICTIVE,
    meals: Array.from({ length: meals }, (_, i) => mealOf(i, rnd, [pool[i % pool.length], pool[(i + 1) % pool.length], pool[(i + 2) % pool.length]])),
    foods: mine,
    deletedFoods: Array.from({ length: 30 }, (_, i) => `aliment-recueil-${pad(i + 1)}`),
    replacements: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`repas-recueil-${pad(i + 1)}`, { [`aliment-recueil-${pad(i + 1)}`]: `aliment-recueil-${pad(i + 21)}`, [`aliment-recueil-${pad(i + 31)}`]: `aliment-recueil-${pad(i + 51)}` }])),
  });
}

/** État fictif qui utilise tous les types d'enregistrements, singletons renseignés compris (modification d'aliment, semaine type, journée, planning). */
export function richUser() {
  const rnd = mulberry32(3);
  const foods = [foodOf(1, rnd), foodOf(2, rnd)];
  const days = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((label, i) => ({ label, active: 300 + 100 * i, cheat: i === 5, seed: i + 1, adjust: 1, meals: [['dejeuner', 'repas-recueil-01']], removed: [] }));
  return sanitizeUser({
    profile: FICTIVE,
    meals: [mealOf(1, rnd, [foods[0].id, 'aliment-recueil-01']), mealOf(2, rnd, [foods[1].id])],
    foods,
    foodEdits: { 'aliment-recueil-01': { name: 'Aliment du recueil renommé', per100: { kcal: 90, protein: 2, carbs: 10, fat: 3, fiber: 1 } } },
    deletedFoods: ['aliment-recueil-09', 'aliment-recueil-02'],
    replacements: { 'repas-recueil-01': { 'aliment-recueil-03': foods[0].id } },
    week: days.map(({ active, cheat }) => ({ active, cheat })),
    day: { active: 600, cheat: false, global: 1, items: [{ meal: 'repas-recueil-01', base: 1 }] },
    plan: { seed: 5, adjust: 1, days },
  });
}
