# src/variants/

Variantes de repas par substitution d'un aliment : noms automatiques et substitution en masse. Fonctions pures (aucun DOM, aucun Vue, aucun stockage). Règles et exemples : `docs/variantes.md`.

- `name.js` : nom d'une variante (règles 1, 2, 3 et repli « (variante) »), formes courtes d'un aliment (`court`), nom unique. Exports : `fold`, `formes`, `canon`, `trouver`, `variantName`, `uniqueName`.
- `bulk.js` : brouillon d'un repas, variante d'un repas pour un aliment remplacé (`variantOf`, partagée avec la substitution d'un repas isolé), aperçu de la substitution en masse (`planBulk`) et échanges à appliquer au planning (`bulkSwaps`). Exports : `draftOf`, `variantOf`, `planBulk`, `bulkSwaps`.

## Ordre des dépendances

`name` ← `src/calc.js`, `src/substitute.js` ; `bulk` ← `name`, `src/planner.js`, `src/substitute.js`. Le remplacement dans le planning vit dans `src/planner/bulk-plan.js`.
