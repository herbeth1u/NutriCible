// src/planner/shopping.js — liste de courses de la semaine (aliments dédoublonnés, quantités cumulées) et son texte à copier.
// Entrées : `ctx` établi avec withPlanMonth et les jours lus par viewPlan ; une liste de courses pour le texte.
// Sorties : shoppingList, shoppingToText, RECIPE_GROUP.

import { convertQty, fmtQty, isConvertible, unitOf } from '../calc.js';
import { inSeason } from '../season.js';
import { monthOf } from './rules.js';

/** Groupe de la liste de courses pour les ingrédients internes des recettes (sans type d'aliment). */
export const RECIPE_GROUP = 'Ingrédients de recettes';

/**
 * Liste de courses : aliments dédoublonnés, quantités cumulées (portion du jour comprise), regroupés par type d'aliment.
 * Les aliments ⇄ sont comptés crus (on achète cru). Les ingrédients internes des recettes forment leur propre groupe.
 * `cheat` : la semaine contient un cheat meal, bloc de composition libre qui n'entre pas dans la liste.
 * `outOfSeason` (par entrée) : un aliment à fenêtre de mois dont au moins un repas de la semaine est hors fenêtre au mois du contexte
 * (appelants : `viewPlan`, avec `withPlanMonth`) ; toujours `false` sans mois.
 */
export function shoppingList(ctx, days) {
  const map = new Map();
  const month = monthOf(ctx);
  let cheat = false;
  for (const d of days) {
    for (const it of d.items) {
      if (!it.meal || it.meal.incomplete) continue;
      if (it.meal.cheat) cheat = true;
      for (const l of it.meal.lines) {
        if (l.missing || !l.food) continue;
        let qty = l.qty * d.factor;
        let state = null;
        if (l.kind === 'food' && isConvertible(l.food)) { qty = convertQty(l.food, qty, l.food.state, 'cru'); state = l.food.state === 'surgelé' ? 'surgelé' : 'cru'; }
        const out = month !== null && l.kind === 'food' && !inSeason(l.food.months, month);
        const e = map.get(l.id) ?? { id: l.id, name: l.food.name, type: l.kind === 'internal' ? RECIPE_GROUP : l.food.type, unit: unitOf(l.food), qty: 0, state, outOfSeason: false };
        e.qty += qty;
        e.outOfSeason ||= out;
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
  for (const g of groups) g.items.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  return { groups, cheat };
}

/** Texte à copier : un titre par type d'aliment, une ligne par aliment (« - 380 g Pâtes complètes (cru) »). */
export function shoppingToText(shopping, title = 'Liste de courses de la semaine') {
  const out = [title];
  for (const g of shopping.groups) {
    out.push('', g.type);
    for (const e of g.items) out.push(`- ${fmtQty(e.qty)} ${e.unit} ${e.name}${e.state ? ` (${e.state})` : ''}${e.outOfSeason ? ' (hors saison)' : ''}`);
  }
  if (shopping.cheat) out.push('', 'Le cheat meal (composition libre) n\'est pas compté.');
  return out.join('\n');
}
