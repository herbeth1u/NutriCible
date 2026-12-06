// tests/format/fixtures.mjs — constructeurs partagés par les tests des formats de données (aliment, repas, données utilisateur, « Ma journée », planning).
import { emptyUser } from '../../src/store/format/sanitize.js';

export const food = (id, name, kcal = 100) => ({ id, name, type: 'Autres', state: 'tel quel', unit: 'g', per100: { kcal, protein: 5, carbs: 10, fat: 2, fiber: 1 }, estimated: false });
export const meal = (id, name, items = [['banane', 100]]) => ({ id, name, category: 'Collation', tags: [], time: 5, notes: '', prep: 'p', variant: 'v', items, internal: [] });
export const user = (o = {}) => ({ ...emptyUser(), ...o });
export const day = (items = [{ meal: 'col-fb-noix-miel', base: 1 }, { meal: 'perso-m1', base: 0.75, own: 1.5 }], o = {}) => ({ active: 375, cheat: false, global: 1.15, items, ...o });
/** Semaine type personnalisée, telle que la sauvegarde la relit : 7 { active, cheat } (sans libellé). */
export const WEEK = [{ active: 0, cheat: false }, { active: 375, cheat: false }, { active: 1125, cheat: false }, { active: 1500, cheat: false }, { active: 0, cheat: false }, { active: 0, cheat: false }, { active: 375, cheat: true }];
/** Planning de la version courante (v 2 : calories actives et cheat meal par jour), sans `month`. */
export const plan = (o = {}) => ({ v: 2, seed: 42, adjust: 1, days: [{ label: 'Lundi', active: 375, cheat: false, seed: 7, adjust: 1, meals: [['Dîner', 'perso-m1'], ['Déjeuner', 'dej-pois-casses-poulet']], removed: [] }, { label: 'Mardi', active: 375, cheat: true, seed: 8, adjust: 1, meals: [['Repas plaisir', 'pla-cheat-buffet']], removed: [] }], ...o });
/** Le même planning relu par la version actuelle : `month` est ajouté (null) quand il manque, dans l'ordre des clés de `sanitizePlan`. */
export const current = (p) => ({ v: p.v, seed: p.seed, month: p.month ?? null, adjust: p.adjust, days: p.days });
