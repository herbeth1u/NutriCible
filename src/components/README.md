# src/components/

Composants Vue de l'interface (objets avec `template`, compilés dans le navigateur). Un dossier par domaine ; `App.js` reste à la racine : c'est la coque (en-tête, onglets, pile de boîtes de dialogue), importée par `src/main.js`.

- `App.js` : coque de l'application ; seul fichier qui connaît tous les onglets et toutes les boîtes de dialogue.
- `common/` : composants partagés par plusieurs domaines (`Modal`, `Bar`, `Pills`, `TweakMark`, `ActiveKcalField`, `FoodPicker`, `AiReplyPanel`) ; index : `src/components/common/README.md`.
- `meals/` : onglet Repas, carte et détail d'un repas, boîtes de dialogue de repas (8 fichiers) ; index : `src/components/meals/README.md`.
- `planner/` : onglet Planificateur en 4 composants ; index : `src/components/planner/README.md`.
- `foods/` : onglet Aliments et ses deux boîtes de dialogue (`FoodsTab`, `FoodFormDialog`, `FoodDeleteDialog`).
- `substitution/` : onglet Substitutions et ajustements, panneau et boîte de dialogue de substitution (`SubstitutionsTab`, `SubstitutePanel`, `SubstituteDialog`).
- `day/` : panneau « Ma journée » (`MyDayPanel`).
- `targets/` : onglet Cibles et hypothèses et boîte de dialogue « Mon profil » (`TargetsTab`, `TargetsBalance`, `ProfileDialog`).
- `backup/` : boîte de dialogue d'export Notion (`ExportDialog`).
- `sync/` : indicateur de synchronisation de l'en-tête, dialogues « Synchronisation » et « Historique » (`SyncIndicator`, `SyncDialog`, `HistoryDialog`, `HistoryVersion`, `labels.js`, `history-labels.js`) ; index : `src/components/sync/README.md`.

## Règles d'import

Un composant importe `../../vue.js`, `../../store.js`, `../../calc.js` et les modules purs de `src/`, les composants de son dossier par `./`, les composants partagés par `../common/` et, au plus, un composant d'un autre domaine (`meals/MealFormDialog` → `substitution/SubstitutePanel`). Aucun composant n'importe `App.js` (aucun cycle : `tests/repo/imports.test.mjs`).
