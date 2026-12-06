// src/components/meals/meal-lines.js — lignes d'ingrédients du formulaire de repas : quantités affichées (cru / cuit, portions), ajout, retrait, substitution intégrée.
// Entrées : le brouillon du repas (`items`, `internal`) et `originIds` (aliments de même rang du repas d'origine, ou null).
// Sorties : useMealLines → { lines, internal, disp, food, stateOf, shown, setQty, portions, setPortions, add, subOpen, toggleSub, pickSub, removeLine } (état réactif local, rien n'est enregistré).
import { reactive, ref } from '../../vue.js';
import * as C from '../../calc.js';
import * as S from '../../store.js';
import { withOrigin } from '../../variants/form-name.js';

export function useMealLines(draft, originIds) {
  const lines = reactive(withOrigin(draft.items.map(([id, g]) => ({ id, g })), originIds));
  const internal = reactive(draft.internal.map(([id, g]) => ({ id, g })));
  const disp = reactive({});
  const food = (id) => S.foodIdx.value.get(id) ?? null;
  const stateOf = (l) => disp[l.id] ?? C.weighState(food(l.id));
  const shown = (l) => { const f = food(l.id); return Math.round((f && f.convertible ? C.convertQty(f, l.g, f.state, stateOf(l)) : l.g) * 10) / 10; };
  const setQty = (l, v) => { const f = food(l.id); const n = +v; l.g = f && f.convertible ? C.convertQty(f, n, stateOf(l), f.state) : n; };
  const portions = (l) => { const p = food(l.id)?.portion; return p ? Math.round((l.g / p.g) * 100) / 100 : null; };
  const setPortions = (l, v) => { const p = food(l.id)?.portion; if (p && +v >= 0) l.g = Math.round(+v * p.g * 10) / 10; };
  const add = (id) => { const f = food(id); lines.push({ id, g: f && f.portion ? f.portion.g : 100, from: null }); };
  // Substitution intégrée : le panneau s'ouvre sous la ligne choisie ; on peut substituer plusieurs aliments avant d'enregistrer.
  const subOpen = ref(null);
  const toggleSub = (i) => { subOpen.value = subOpen.value === i ? null : i; };
  const pickSub = (i, { foodId, qty }) => { lines.splice(i, 1, { id: foodId, g: qty, from: lines[i].from }); subOpen.value = null; };
  const removeLine = (i) => { lines.splice(i, 1); subOpen.value = null; };
  return { lines, internal, disp, food, stateOf, shown, setQty, portions, setPortions, add, subOpen, toggleSub, pickSub, removeLine };
}
