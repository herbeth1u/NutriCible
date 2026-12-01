# Planificateur : liste de courses, compteurs et « Où est-il ? »

La liste de courses (`src/planner/shopping.js`, composant `PlannerShopping.js`) cumule les aliments des repas de la semaine, convertis en cru, groupés par type. Elle compte ses aliments et chaque ligne ouvre une modale qui dit dans quels repas il sert. Tout est dérivé de `viewPlan` : rien n'est stocké, aucune donnée ni le format de la sauvegarde ne changent. Contexte : `docs/planificateur/vue-d-ensemble.md`.

## Compteurs

`shoppingList(ctx, days)` garde sa forme et gagne des champs :

- `groups[i].count` : nombre de lignes du groupe ;
- `total` : somme des `count` des groupes **autres que** `RECIPE_GROUP` (les aliments à acheter) ; `recipeTotal` : `count` du groupe des ingrédients de recettes (0 s'il est absent) ;
- par entrée, `kind` (`'food'` ou `'internal'`) et `uses` : nombre de repas de la semaine (entrées `d.items`) où elle apparaît, un repas comptant **une fois** même s'il porte deux lignes du même aliment.

`shoppingCountLabel` rend « 43 aliments », « 1 aliment » ou « 43 aliments + 3 ingrédients de recettes » : le même texte sert au titre de l'écran (« Liste de courses · 43 aliments ») et au texte copié. Le texte copié a pour titre `Liste de courses de la semaine (43 aliments)` et pour titres de groupe `Légumes (6)` ; les lignes d'aliment, la note du cheat meal et le cas « Aucun aliment à acheter » (titre seul, sans compteur ni bouton) sont inchangés. L'écran écrit « Légumes · 6 » ; le groupe des ingrédients de recettes affiche son nombre mais n'entre pas dans le total.

## Quantité d'achat : `shopQty`

`shopQty(ligne, facteur)` rend `{ qty, state }` : la quantité de la ligne à la portion du jour, convertie en cru si l'aliment est convertible (`state` vaut `'cru'` ou `'surgelé'`), sinon telle quelle (`state` null). `shoppingList` et `foodUsage` l'utilisent toutes les deux : la modale et la liste ne peuvent pas diverger.

## `foodUsage(days, foodId)`

Fonction pure de `src/planner/usage.js`, sur les `days` de `viewPlan`. Elle rend une ligne par repas de la semaine qui contient l'aliment (ou l'ingrédient interne) `foodId`, triée par jour puis par rang : `{ dayIndex, dayLabel, mealIndex, slot, mealId, meal, kcal, qty, state, tweaked, lines }`. `kcal` est celui du repas à la portion du jour ; `lines` détaille chaque ligne du repas portant l'aliment (`lineIndex`, `foodIndex` = rang parmi les lignes d'aliment comme dans `SubstituteDialog` et null pour un ingrédient interne, `qty`), sans jamais les fusionner. Un repas introuvable, incomplet ou cheat meal est ignoré, et un repas retiré (`removedItems`) n'est pas dans `d.items` : il n'apparaît ni dans la liste ni dans la modale, et réapparaît s'il est rétabli. Le store l'expose sous `usageOf(foodId)` (`docs/store.md`).

## Modale « Où est-il ? »

Boîte `shoppingUsage` (`ShoppingUsageDialog.js`, `S.openDialog('shoppingUsage', { foodId })`, enregistrée dans `DIALOGS` de `App.js`). Titre « Où est « Riz complet » cette semaine ? », sous-titre « 5 repas · 612 g au total (cru) ». Un tableau (Jour, Repas, Créneau, kcal, Quantité, Actions) avec un pied qui totalise les quantités ; sous 480 px chaque ligne devient une carte. Le nom du repas ouvre sa fiche comme dans le planning ; ⇄ ouvre `mealSwap` par-dessus (`pushDialog`) et ✕ retire le repas (`S.removePlanMeal`) sans fermer la modale. Tout est relu de `usageOf` et de `planView` : la modale se met à jour après un remplacement, un retrait ou « Annuler » ; quand le dernier repas disparaît, elle affiche « Cet aliment n'est plus dans aucun repas de la semaine. » et un bouton Fermer. La ligne de la liste et la modale existent aussi pour un ingrédient de recettes.

## Invariants (testés)

- `total` = somme des `count` hors `RECIPE_GROUP` ; `uses` de chaque entrée = `foodUsage(days, id).length`.
- Pour tout aliment de la liste, la somme des `qty` de `foodUsage` = `qty` de l'entrée (écart < 1e-6).
- `foodUsage` ne rend jamais un repas retiré, incomplet ou cheat meal.
- Tests : `tests/planner/usage.test.mjs` (30 graines, exclusions, lignes multiples, ingrédient interne) et `tests/planner/shopping.test.mjs` (semaine de référence : graine 14, profil fictif, 43 aliments ; textes copiés).
