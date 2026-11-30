// src/calc.js — façade du calcul : le code vit dans src/calc/ (index et ordre des dépendances : src/calc/README.md).
// Aucune logique ici ; les importeurs (store, composants, tests) gardent ce chemin. Tous les exports des sous-modules sont publics.
// Règle d'or : UNE SEULE fonction de calcul (resolveMeal, src/calc/meal.js) sert aux repas du recueil et aux repas perso. Aucun total stocké.
export * from './calc/macros.js';
export * from './calc/format.js';
export * from './calc/cooking-states.js';
export * from './calc/food-index.js';
export * from './calc/meal.js';
export * from './calc/filters.js';
export * from './calc/totals.js';
export * from './calc/profile.js';
export * from './calc/balance.js';
export * from './calc/texts.js';
