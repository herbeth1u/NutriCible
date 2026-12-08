// src/planner/shopping.js — liste de courses de la semaine (aliments dédoublonnés, quantités cumulées) et son texte à copier.
// Entrées : `ctx` établi avec withPlanMonth et les jours lus par viewPlan ; une liste de courses pour le texte.
// Sorties : shoppingList (groupes avec `count`, entrées avec `kind` et `uses`, `total`, `recipeTotal`), shopQty, shoppingCountLabel, shoppingToText, RECIPE_GROUP.

import { convertQty, fmtQty, isConvertible, unitOf } from '../calc.js';
import { inSeason } from '../season.js';
import { monthOf } from './rules.js';

/** Groupe de la liste de courses pour les ingrédients internes des recettes (sans type d'aliment). */
export const RECIPE_GROUP = 'Ingrédients de recettes';

/**
 * Quantité d'achat d'une ligne de repas à la portion `factor` du jour : crue si l'aliment est convertible (on achète cru), sinon telle quelle.
 * Partagée par la liste de courses et par `foodUsage` (modale « Où est-il ? ») : les deux ne peuvent pas diverger. `state` : 'cru', 'surgelé' ou null.
 */
export function shopQty(l, factor) {
  let qty = l.qty * factor;
  let state = null;
  if (l.kind === 'food' && isConvertible(l.food)) { qty = convertQty(l.food, qty, l.food.state, 'cru'); state = l.food.state === 'surgelé' ? 'surgelé' : 'cru'; }
  return { qty, state };
}

/**
 * Liste de courses : aliments dédoublonnés, quantités cumulées (portion du jour comprise), regroupés par type d'aliment.
 * Les aliments ⇄ sont comptés crus (on achète cru). Les ingrédients internes des recettes forment leur propre groupe.
 * `cheat` : la semaine contient un cheat meal, bloc de composition libre qui n'entre pas dans la liste.
 * `outOfSeason` (par entrée) : un aliment à fenêtre de mois dont au moins un repas de la semaine est hors fenêtre au mois du contexte
 * (appelants : `viewPlan`, avec `withPlanMonth`) ; toujours `false` sans mois.
 * Compteurs : `count` (lignes d'un groupe), `total` (aliments à acheter : groupes hors `RECIPE_GROUP`), `recipeTotal` (ingrédients de recettes) ;
 * `kind` ('food' ou 'internal') et `uses` (repas de la semaine où l'entrée apparaît, un repas compté une fois même avec deux lignes du même aliment) par entrée.
 */
export function shoppingList(ctx, days) {
  const map = new Map();
  const month = monthOf(ctx);
  let cheat = false;
  for (const d of days) {
    for (const it of d.items) {
      if (!it.meal || it.meal.incomplete) continue;
      if (it.meal.cheat) cheat = true;
      const inMeal = new Set(); // entrées déjà comptées dans ce repas (`uses`)
      for (const l of it.meal.lines) {
        if (l.missing || !l.food) continue;
        const { qty, state } = shopQty(l, it.factor ?? d.factor);
        const out = month !== null && l.kind === 'food' && !inSeason(l.food.months, month);
        const e = map.get(l.id) ?? { id: l.id, name: l.food.name, type: l.kind === 'internal' ? RECIPE_GROUP : l.food.type, kind: l.kind, unit: unitOf(l.food), qty: 0, state, outOfSeason: false, uses: 0 };
        e.qty += qty;
        e.outOfSeason ||= out;
        if (!inMeal.has(l.id)) { inMeal.add(l.id); e.uses += 1; }
        map.set(l.id, e);
      }
    }
  }
  const order = [...ctx.config.foodTypes, RECIPE_GROUP];
  const rank = (t) => { const i = order.indexOf(t); return i < 0 ? order.length : i; };
  const groups = [];
  for (const e of map.values()) {
    let g = groups.find((x) => x.type === e.type);
    if (!g) { g = { type: e.type, items: [] }; groups.push(g); }
    g.items.push(e);
  }
  groups.sort((a, b) => rank(a.type) - rank(b.type));
  for (const g of groups) { g.items.sort((a, b) => a.name.localeCompare(b.name, 'fr')); g.count = g.items.length; }
  const recipeTotal = groups.find((g) => g.type === RECIPE_GROUP)?.count ?? 0;
  const total = groups.reduce((n, g) => (g.type === RECIPE_GROUP ? n : n + g.count), 0);
  return { groups, cheat, total, recipeTotal };
}

const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
/** « 43 aliments », ou « 43 aliments + 3 ingrédients de recettes » ; « 1 aliment » au singulier. Même texte dans l'écran et dans le texte copié. */
export const shoppingCountLabel = ({ total, recipeTotal }) => plural(total, 'aliment', 'aliments') + (recipeTotal > 0 ? ` + ${plural(recipeTotal, 'ingrédient de recettes', 'ingrédients de recettes')}` : '');

/**
 * Texte à copier : un titre avec le nombre d'aliments (« Liste de courses de la semaine (43 aliments) »), un titre par type d'aliment avec son nombre
 * (« Légumes (6) »), une ligne par aliment (« - 380 g Pâtes complètes (cru) »). Une semaine sans aliment : le titre seul, sans compteur.
 */
export function shoppingToText(shopping, title = 'Liste de courses de la semaine') {
  const out = [shopping.groups.length ? `${title} (${shoppingCountLabel(shopping)})` : title];
  for (const g of shopping.groups) {
    out.push('', `${g.type} (${g.count})`);
    for (const e of g.items) out.push(`- ${fmtQty(e.qty)} ${e.unit} ${e.name}${e.state ? ` (${e.state})` : ''}${e.outOfSeason ? ' (hors saison)' : ''}`);
  }
  if (shopping.cheat) out.push('', 'Le cheat meal (composition libre) n\'est pas compté.');
  return out.join('\n');
}
