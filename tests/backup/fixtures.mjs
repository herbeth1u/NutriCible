// tests/backup/fixtures.mjs — constructeurs partagés par les tests de la sauvegarde (aliment, repas, données utilisateur, « Ma journée », planning).
import { emptyUser } from '../../src/backup.js';

export const food = (id, name, kcal = 100) => ({ id, name, type: 'Autres', state: 'tel quel', unit: 'g', per100: { kcal, protein: 5, carbs: 10, fat: 2, fiber: 1 }, estimated: false });
export const meal = (id, name, items = [['banane', 100]]) => ({ id, name, category: 'Collation', contexts: ['Jour de repos'], tags: [], time: 5, notes: '', prep: 'p', variant: 'v', items, internal: [] });
export const user = (o = {}) => ({ ...emptyUser(), ...o });
export const day = (items = [{ meal: 'col-fb-noix-miel', base: 1 }, { meal: 'perso-m1', base: 0.75, own: 1.5 }], o = {}) => ({ dayType: 'courte', global: 1.15, items, ...o });
export const WEEK = ['j-repos', 'j-courte', 'j-moyenne', 'j-longue', 'j-dimanche', 'j-veille-longue', 'j-cheat'];
/** Planning tel qu'une version antérieure l'enregistrait (sans `month`). */
export const plan = (o = {}) => ({ v: 1, seed: 42, adjust: 1, days: [{ label: 'Lundi', dayType: 'courte', seed: 7, adjust: 1, meals: [['Dîner', 'perso-m1'], ['Déjeuner', 'dej-pois-casses-poulet']], removed: [] }, { label: 'Mardi', dayType: 'cheat', seed: 8, adjust: 1, meals: [['Repas plaisir', 'pla-cheat-buffet']], removed: [] }], ...o });
/** Le même planning relu par la version actuelle : `month` est ajouté (null), dans l'ordre des clés de `sanitizePlan`. */
export const current = (p) => ({ v: p.v, seed: p.seed, month: p.month ?? null, adjust: p.adjust, days: p.days });
