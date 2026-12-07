// tests/helpers.mjs — utilitaires partagés (ce fichier n'est pas un test).
// ATTENTION : les tests utilisent exclusivement des profils FICTIFS.
import { loadData } from '../scripts/validate-data.mjs';
import { buildFoodIndex, profileStatus, resolveMeal } from '../src/calc.js';
import { effectiveWeek } from '../src/week.js';

/** Profil fictif (aucune personne réelle). */
export const FICTIVE = { sex: 'M', age: 30, heightCm: 180, weightKg: 75, weightMinKg: null, weightMaxKg: null, restingKcal: null };
export const FICTIVE_F = { sex: 'F', age: 40, heightCm: 165, weightKg: 60, weightMinKg: null, weightMaxKg: null, restingKcal: null };
/** Deux variantes fictives, sans valeur « au repos » saisie (repos = métabolisme de base × 1,2) : léger (52 kg) et lourd (95 kg). */
export const FICTIVE_LEGER = { sex: 'F', age: 40, heightCm: 160, weightKg: 52, weightMinKg: null, weightMaxKg: null, restingKcal: null };
export const FICTIVE_LOURD = { sex: 'M', age: 25, heightCm: 190, weightKg: 95, weightMinKg: null, weightMaxKg: null, restingKcal: null };

/** Informations de budget (lot 3) : le bonus de la veille d'une grosse sortie et sa reprise, affichés par le planificateur sans être une règle non tenue. */
const BUDGET_INFO = ['bonus', 'bonus-take'];
/** Avertissements d'un planning hors « macro-week » (manque de macros, toujours affiché) et hors informations de budget : ce sont les règles alimentaires. */
export const rulesWarnings = (view) => view.warnings.filter((x) => x.code !== 'macro-week' && !BUDGET_INFO.includes(x.code));

export const near = (assert, a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

/** Données réelles du projet, résolues avec la fonction de calcul unique. */
export async function world(overrides = {}) {
  const d = await loadData();
  const internal = d.internal.ingredients;
  const foodIdx = buildFoodIndex({ foods: d.foods.foods, internal, ...overrides });
  const internalIdx = new Map(internal.map((i) => [i.id, i]));
  const ctx = { foodIdx, internalIdx, config: d.config, repl: overrides.repl };
  const meals = d.meals.meals.map((m) => resolveMeal({ ...m, origin: 'recueil' }, ctx));
  return { ...d, internal, foodIdx, internalIdx, ctx, meals, mealIdx: new Map(meals.map((m) => [m.id, m])) };
}

/**
 * Recueil de référence figé : les 199 repas d'avant l'ajout des nouveaux aliments. Les tests qui fixent un résultat tiré
 * (semaine de graine 14, tableaux de substitution, compteurs, garde-fous statistiques) lisent ce recueil avec `referenceWorld` :
 * ajouter des repas au recueil ne décale plus leurs tirages. Un repas de cette liste retiré ou renommé fait échouer `referenceWorld`.
 * La semaine de graine 14 elle-même est figée dans `tests/reference-plan.mjs` : un changement du tirage ne la décale pas non plus.
 */
export const REFERENCE_MEAL_IDS = [
  'col-banane-beurre-cacahuetes', 'col-fb-noix-miel', 'col-galettes-carre-frais', 'col-tartine-confiture',
  'col-dattes-amandes', 'col-guacamole-concombre', 'col-oeuf-dur-clementines', 'col-fb-fruits-rouges-chia',
  'col-carre-frais-kiwi-noix', 'col-pamplemousse-fb-sirop', 'col-sandwich-poulet', 'col-ete-litchis-fb',
  'col-ete-figues-fb-noix', 'col-ete-reine-claude-fb-amandes', 'col-tartine-carre-frais-confiture-mirabelles',
  'col-concombre-houmous-galettes', 'col-fb-goji-pruneaux', 'col-fb-mangue-ananas-chia',
  'col-pomme-fb-noix-cannelle', 'col-fb-compote-amandes', 'col-banane-poelee-fb-cannelle', 'col-pommes-four-fb-noix',
  'col-ete-figues-roties-fb-amandes', 'col-ete-quetsches-roties-fb-amandes', 'col-ananas-poele-fb-chia',
  'col-fraises-compotees-fb-amandes', 'col-milkshake-banane-cacahuete', 'col-smoothie-fraises-fb-chia',
  'col-smoothie-mangue-ananas-fb-amandes', 'col-creme-glacee-banane-fraises', 'col-houmous-express-pois-chiches',
  'col-mousse-chocolat-avocat-banane', 'col-cookies-avoine-banane-dattes-fb', 'col-clafoutis-quetsches-mixe',
  'col-tartine-beurre-amandes-poire', 'dej-concombre-pois-chiches-thon', 'dej-concombre-lentilles-oeuf',
  'dej-riz-thon-avocat', 'dej-pates-poulet-guacamole', 'dej-pommes-de-terre-sardines',
  'dej-betterave-lentilles-corail', 'dej-pois-casses-poulet', 'dej-saumon-pamplemousse', 'dej-ete-melon-poulet',
  'dej-ete-litchis-poulet-riz', 'dej-litchis-conserve-thon', 'dej-hiver-butternut-lentilles',
  'dej-hiver-potimarron-haricots-rouges', 'dej-gros-pates-thon-pois-chiches', 'dej-gros-riz-poulet-haricots',
  'dej-veille-semoule-thon', 'dej-endive-concombre-crevettes-houmous', 'dej-endive-poire-crevettes-noix',
  'dej-automne-pomme-poulet-endive', 'dej-mangue-crevettes-concombre-riz', 'dej-ananas-thon-pois-chiches',
  'dej-ete-figues-poulet-carre-frais', 'dej-ete-reine-claude-thon-riz', 'dej-veille-semoule-poulet-carottes',
  'dej-veille-pommes-de-terre-thon-oeufs', 'dej-gros-semoule-saumon-lentilles',
  'dej-gros-pates-poulet-haricots-rouges', 'dej-gros-pommes-de-terre-thon-pois-chiches',
  'dej-gros-riz-crevettes-haricots-rouges', 'dej-lendemain-lentilles-poulet-carottes',
  'dej-lendemain-pois-chiches-thon-concombre', 'dej-lendemain-crevettes-pamplemousse-riz',
  'dej-veille-poulet-pommes-de-terre-carottes', 'dej-veille-semoule-dinde-courgette',
  'dej-lendemain-haricots-rouges-thon-betterave', 'dej-veille-semoule-poulet-courgette-oeufs',
  'dej-lendemain-semoule-poulet-pois-chiches', 'din-poulet-courgette-champignons', 'din-dinde-curry-potimarron',
  'din-saumon-poireau-pommes-de-terre', 'din-colin-ratatouille-semoule', 'din-foie-porc-champignons',
  'din-foie-boeuf-poireau-lentilles-corail', 'din-coeur-boeuf-carottes-pates', 'din-rognons-champignons-riz',
  'din-omelette-courgette-pommes-de-terre', 'din-tex-mex-dinde', 'din-galettes-poulet', 'din-crozets-poireau-dinde',
  'din-pois-casses-dinde', 'din-saumon-butternut-riz', 'din-veille-poulet-semoule', 'din-veille-colin-riz',
  'din-veille-saumon-pommes-de-terre', 'din-poulet-oignon-patate-douce-chou-fleur',
  'din-crevettes-chou-fleur-riz-complet', 'din-colin-patate-douce-chou-fleur',
  'din-dinde-oignon-chou-fleur-lentilles-corail', 'din-poulet-curry-mangue-riz-complet',
  'din-dinde-ananas-riz-complet', 'din-saumon-pomme-endive-pommes-de-terre',
  'din-gnocchis-pommes-de-terre-poulet-champignons', 'din-gnocchis-patate-douce-crevettes-courgette',
  'din-gnocchis-potimarron-dinde-poireau', 'din-gnocchis-butternut-saumon-chou-fleur',
  'din-gnocchis-pois-chiches-dinde-ratatouille', 'din-crevettes-mangue-ananas-poeles-riz',
  'din-poulet-pommes-poelees-patate-douce', 'din-dinde-figues-roties-semoule',
  'din-veloute-potimarron-lentilles-corail-poulet', 'din-soupe-poireaux-pommes-de-terre-saumon',
  'din-veloute-courgette-carre-frais-omelette', 'din-veloute-pois-casses-carottes-dinde',
  'din-veloute-chou-fleur-patate-douce-crevettes', 'din-veloute-butternut-pois-chiches-dinde',
  'din-puree-patate-douce-pois-chiches-colin', 'din-mousseline-chou-fleur-pommes-de-terre-poulet',
  'din-soupe-lentilles-corail-carottes-oeufs', 'din-veille-dinde-pommes-de-terre-carottes',
  'din-veille-crevettes-semoule-courgette', 'din-dense-pates-dinde-ratatouille', 'din-dense-poulet-patate-douce-riz',
  'din-veille-colin-semoule-courgette', 'din-dense-gnocchis-poulet-courgette', 'eff-electrolytes', 'eff-1h-40g',
  'eff-1h30-50g', 'eff-2h-50g', 'eff-3h-50g', 'eff-4h-55g', 'eff-5h-60g', 'eff-naturel-2h', 'eff-puree-2h',
  'pdj-porridge-banane-chia', 'pdj-bol-muesli-fruits-rouges', 'pdj-bol-muesli-chocolat-banane',
  'pdj-tartines-beurre-cacahuetes', 'pdj-oeufs-brouilles-pain', 'pdj-bol-all-bran', 'pdj-overnight-oats',
  'pdj-tartines-carre-frais-poulet', 'pdj-galettes-oeuf-cancoillotte', 'pdj-pancakes-banane-avoine',
  'pdj-smoothie-bowl', 'pdj-bol-muesli-fruits-secs', 'pdj-porridge-cacao', 'pdl-riz-au-lait', 'pdl-semoule-au-lait',
  'pdl-galettes-confiture', 'pdl-porridge-leger', 'pdl-semoule-fromage-blanc', 'pdj-bol-fb-mangue-ananas-goji',
  'pdj-overnight-oats-mangue-ananas', 'pdj-porridge-pomme-cannelle-pruneaux', 'pdj-overnight-oats-poire-noix',
  'pdj-bol-fb-mirabelles-muesli', 'pdj-overnight-oats-quetsches-amandes', 'pdj-tartines-fb-confiture-quetsches',
  'pdj-scrambled-oats-compote', 'pdl-semoule-lait-compote', 'pdj-porridge-poire-rotie-amandes',
  'pdj-scrambled-oats-banane-poelee', 'pdj-porridge-reine-claude-poelees-noix',
  'pdj-porridge-compote-fruits-rouges-fb', 'pdl-semoule-lait-mirabelles-poelees',
  'pdj-smoothie-bowl-mangue-ananas-fb', 'pdj-milkshake-chocolat-banane-avoine', 'pdj-smoothie-poire-avoine-amandes',
  'pdj-pancakes-patate-douce-avoine', 'pdj-crepes-avoine-compote-fb', 'pdj-gateau-pomme-avoine-mixe',
  'pdj-smoothie-bowl-fruits-rouges-muesli', 'pdj-smoothie-banane-cacahuete-avoine', 'pdl-smoothie-leger-banane-miel',
  'pdl-smoothie-leger-mangue-ananas', 'rec-fb-banane-muesli',
  'rec-pain-poulet-carre-frais', 'rec-fb-fruits-rouges-miel', 'rec-omelette-pain', 'rec-porridge-cacao',
  'rec-galettes-carre-frais-dattes', 'rec-smoothie-lait-poudre', 'rec-pdt-oeufs-guacamole',
  'rec-porridge-poire-rotie-miel', 'rec-semoule-lait-mangue-poelee', 'rec-milkshake-chocolat-banane',
  'rec-smoothie-mangue-ananas-fb', 'rec-smoothie-banane-cacahuete-miel', 'rec-smoothie-fruits-rouges-fb-miel',
  'rec-smoothie-bowl-banane-fraises-flocons', 'rec-veloute-patate-douce-lentilles-corail', 'pla-cheesecake-base',
  'pla-cheesecake-allege', 'pla-cheesecake-sans-nappage', 'pla-pizza-margherita', 'pla-pizza-poulet-champignons',
  'pla-pizza-thon-courgette', 'pla-pizza-sardines-ratatouille', 'pla-pizza-potimarron-saint-nectaire',
  'pla-pizza-butternut-carre-automnal', 'pla-cheat-buffet', 'pla-cheat-burger'
];

/** `world()` limité au recueil de référence figé (`REFERENCE_MEAL_IDS`) : mêmes aliments, config et jours, mais sans les repas ajoutés depuis. */
export async function referenceWorld(overrides = {}) {
  const w = await world(overrides);
  const wanted = new Set(REFERENCE_MEAL_IDS);
  const meals = w.meals.filter((m) => wanted.has(m.id));
  if (meals.length !== wanted.size) throw new Error(`recueil de référence : ${wanted.size - meals.length} repas introuvables (retirés ou renommés ?) ; mettre à jour REFERENCE_MEAL_IDS dans tests/helpers.mjs`);
  return { ...w, meals, mealIdx: new Map(meals.map((m) => [m.id, m])) };
}

/** `world()` sans les plats à manger en plusieurs fois du recueil (quiches) : pour les tests de règles de repas ordinaires (variété, échanges) qui ne tirent pas de paquet de parts. */
export async function ordinaryWorld(overrides = {}) {
  const w = await world(overrides);
  const meals = w.meals.filter((m) => !m.batchParts);
  return { ...w, meals, mealIdx: new Map(meals.map((m) => [m.id, m])) };
}

/** Contexte du planificateur (profil fictif ; `profile: null` = profil vide, sans budget). `meals` : repas à utiliser à la place de ceux du recueil. `week` : semaine type de data/days.json. */
export function plannerCtx(w, profile = FICTIVE, { meals = w.meals } = {}) {
  return { meals, mealIdx: new Map(meals.map((m) => [m.id, m])), foodIdx: w.foodIdx, config: w.config, profile: profile && profileStatus(profile).complete ? profile : null, week: effectiveWeek(w.days.week, null), month: null };
}

/** Même contexte, retouche des quantités active (`true`) ou désactivée (`false`, comportement d'avant le lot) ; `null` retire le bloc `planner.tune`. */
export function tuneCtx(ctx, enabled = true) {
  const { tune, ...planner } = ctx.config.planner;
  return { ...ctx, config: { ...ctx.config, planner: enabled === null ? planner : { ...planner, tune: { ...tune, enabled } } } };
}

/** Jours { active, cheat } types pour les tests du planificateur (valeurs figées, indépendantes de data/). */
export const DAYS = { repos: { active: 0, cheat: false }, courte: { active: 375, cheat: false }, moyenne: { active: 1125, cheat: false }, longue: { active: 1500, cheat: false }, cheat: { active: 375, cheat: true } };
/** Les 7 jours identiques : `day` (un élément de DAYS ou { active, cheat }). */
export const uniformDays = (day) => Array(7).fill(day);
