# src/styles/

CSS maison de NutriCible, en huit feuilles chargées par `index.html` dans cet ordre (c'est l'ordre de la cascade : ne pas le changer sans relire ce fichier). Aucun préprocesseur : l'application est servie telle quelle. Thèmes clair et sombre par variables CSS (`prefers-color-scheme`, ou `data-theme` posé par l'interface), mobile d'abord.

- `tokens.css` : variables CSS et thèmes clair et sombre (couleurs, ombre, rayon, police), teinte d'information (bleu).
- `base.css` : éléments de base, structure de la page (en-tête, onglets, mise en page, toast), boutons, pastilles, badges, avis (`.notice.info`), `prefers-reduced-motion`.
- `meals.css` : recueil de repas (filtres, résultats, cartes, ingrédients) et onglet Aliments (tableau et cartes).
- `dialogs.css` : boîtes de dialogue, formulaires, sélecteur d'aliments, aperçu et impact d'une modification.
- `day-targets.css` : « Ma journée », onglet Cibles (barres, semaine type), curseur global de portions, fiche repas en popup, impression.
- `substitution.css` : substitution d'aliments (bouton ⇄, panneau, liste d'aliments proches).
- `planner.css` : Planificateur de semaine (jours, bilan, liste de courses), remplacement d'un repas, pastille de retouche « ± ».
- `sync.css` : indicateur de synchronisation de l'en-tête (teintes, rotation coupée en mouvement réduit, icône seule sous 640 px) et dialogues « Synchronisation » et « Historique » (liste des versions, panneau d'une version).

## Ordre de la cascade

Deux règles de même spécificité qui visent le même élément se départagent par l'ordre de chargement. Le découpage a gardé les règles à l'identique ; seules des règles qui ne peuvent pas viser le même élément ont changé de place l'une par rapport à l'autre. Les points à retenir :

- `substitution.css` se charge avant `planner.css` (comme `features.css` avant son découpage) : `.subpanel > p` et `.tweak-notice p` se partagent une marge, et l'ordre inverse pourrait changer leur résultat sur un paragraphe qui serait dans les deux.
- Une règle `@media` suit les règles qu'elle surcharge, dans la même feuille (`.layout` dans `base.css`, `.myday` dans `day-targets.css`, `.modal` dans `dialogs.css`, les tableaux d'aliments dans `meals.css`).
- Le bloc `@media print` vient à la suite des règles de cartes et de « Ma journée » qu'il surcharge (`day-targets.css`).

## Ajouter une règle

La mettre dans la feuille de son domaine, après les règles de même spécificité qu'elle surcharge, puis ajouter la feuille à `index.html` si on en crée une (et une ligne ici). Une feuille ne dépasse pas 12 Ko.
