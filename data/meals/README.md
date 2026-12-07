# data/meals/

Repas du recueil, un fichier par volume de catégorie (12 Ko au plus). L'ordre des volumes et des repas fixe l'ordre des tirages du planificateur : ajouter un repas en fin du dernier volume de sa catégorie. Déclaré dans `data/manifest.json`.

Champ facultatif `batchParts` (entier de 2 à 6, jamais sur un cheat meal) : le repas est un plat cuisiné en une fois et mangé en `batchParts` repas ; les quantités `items` et `internal` sont celles **d'une part**. Forme et règles : `docs/modele-de-donnees.md`.

- `petit-dejeuner-1.json` : Petit-déjeuner.
- `petit-dejeuner-2.json` : Petit-déjeuner.
- `petit-dejeuner-3.json` : Petit-déjeuner.
- `dejeuner-1.json` : Déjeuner.
- `dejeuner-2.json` : Déjeuner.
- `dejeuner-3.json` : Déjeuner.
- `diner-1.json` : Dîner.
- `diner-2.json` : Dîner.
- `diner-3.json` : Dîner.
- `collation-1.json` : Collation.
- `collation-2.json` : Collation.
- `recuperation-1.json` : Récupération.
- `pendant-l-effort-1.json` : Pendant l'effort.
- `repas-plaisir-1.json` : Repas plaisir.
