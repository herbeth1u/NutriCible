# src/store/

Store de l'application : état Vue réactif, valeurs dérivées, persistance préfixée et actions de l'interface. `src/store.js` est la façade : elle réexporte les noms publics, et les composants (`S.generatePlan()`, `S.state`…) et les tests gardent ce chemin. Les sous-modules s'importent directement entre eux, jamais via la façade. Actions et état décrits dans `docs/store.md` ; synchronisation : `docs/synchronisation.md`.

- `storage.js` : seul module qui touche au stockage (clés préfixées, repli en mémoire). Exports : `PREFIX`, `storageAvailable`, `readKey`, `writeKey`, `removeKey`.
- `ids.js` : identifiants des repas et aliments perso. Export : `uid`.
- `format/` : modèle des données utilisateur (assainissement et migrations de format) ; index : `src/store/format/README.md`.
- `state.js` : l'objet `state`, créé ici et nulle part ailleurs (dont `state.sync`, publié par `sync.js`). Exports : `state`, `plain`.
- `ui.js` : onglet, pile de boîtes de dialogue, toast, thème, copie, téléchargement. Exports : `setTab`, `openDialog`, `pushDialog`, `replaceDialog`, `closeDialog`, `closeAllDialogs`, `toast`, `cycleTheme`, `copyWithToast`, `downloadFile`, `applyTheme`.
- `derived.js` : tous les `computed` (aliments, repas, cible de « Ma journée », semaine type et son budget, mois, planning lu). Exports : `config`, `foodIdx`, `foods`, `meals`, `mealIdx`, `dayTarget`, `dayRows`, `dayTotals`, `week`, `weekCustom`, `weekPlan`, `weekTargets`, `clockMonth`, `monthSelected`, `plannerCtx`, `planView`…
- `settings.js` : profil, semaine type `{ active, cheat }` par jour, mois forcé du Planificateur. Exports : `saveProfile`, `setWeekDay`, `resetWeek`, `setMonth`.
- `meals.js` : repas perso, brouillons de duplication et de substitution, fiche repas. Exports : `duplicateDraft`, `substitutionDraft`, `saveMeal`, `deleteMeal`, `openMealSheet`, `startSubstitution`…
- `variants.js` : substitution en masse, lecture seule : aperçu des variantes, pastilles des candidats, contrôle des noms ; prompt et réponse d'une IA par copier-coller (config et repas lus ici, logique dans `src/ai/`). Exports : `bulkTotal`, `bulkBadges`, `bulkPreview`, `bulkIssues`, `aiLines`, `aiPrompt`, `aiReply`, `variantsItems`, `variantsPrompt`, `variantsReply`, `formAiItem`. (L'application au planning est `applyBulkSubstitution`, dans `plan.js`.)
- `improve.js` : « Améliorer mes repas avec une IA » (lot D) : repas perso envoyés, aperçu avant / après, application en une écriture, annulation en mémoire. Exports : `improveItems`, `improveReply`, `improvePreview`, `applyImprove`, `undoImprove`, `dismissImproveUndo`, `improveUndo`.
- `foods.js` : aliments perso, modification, suppression, restauration. Exports : `addFood`, `updateFood`, `deleteFood`, `restoreFood`, `foodNames`, `mealsUsing`…
- `day.js` : actions de « Ma journée ». Exports : `addToDay`, `replaceInDay`, `setDayFactor`, `setMyDayActive`, `setMyDayCheat`, `clearDay`, `loadDay`…
- `plan.js` : actions du planificateur, annulation d'un niveau, ajustements, remplacement d'une variante. Exports : `generatePlan`, `setPlanDayActive`, `setPlanDayCheat`, `swapPlanMeal`, `undoPlan`, `addPlanDayToMyDay`, `usageOf`, `applyBulkSubstitution`, `applyReplace`…
- `plan-confirm.js` : confirmation avant d'écraser un planning existant (l'interface ne lance jamais `generatePlan` ni `regeneratePlanDay` directement) : sans planning l'action s'exécute, sinon la boîte `confirmPlan` s'ouvre (une seule à la fois). Exports : `requestGenerate`, `requestReset`, `requestRegenerateDay` (renvoient `'done'` ou `'asked'`), `confirmPlanAction`.
- `stored.js` : lecture et assainissement des données utilisateur du stockage (au chargement et à la prise de verrou de la synchronisation). Exports : `USER_KEYS`, `readStoredUser`.
- `sync.js` : intégration de la synchronisation (src/sync/) : port du moteur, observateur des neuf sources de données, verrou d'onglet (`nutricible-sync`), état publié dans `state.sync` ; clés `sync`, `sync-conn`, `sync-copy` jamais exportées. Aucune requête sans `sync-conn`. Exports : `startSync`, `stopSync`, `syncNow`, et pour `sync-connect.js` et `sync-history.js` : `readConn`, `copyInfo`, `createPort`, `isSyncActive`, `syncEngine`.
- `sync-remote.js` : aides de la connexion : valeurs par défaut des singletons, lecture du fichier distant avec mise à niveau en mémoire (`MIGRATIONS`), échecs en résultats. Exports : `isDefault`, `migrateInMemory`, `upgradeWith`, `pullRemote`, `failOf`.
- `sync-connect.js` : connexion à un dépôt, déconnexion et restauration de la copie de sécurité ; ordre sûr : contrôle, copie, lecture, puis toute écriture. Exports : `connectSync`, `disconnectSync`, `restoreSyncCopy`.
- `sync-history.js` : historique des versions du fichier de synchronisation : liste paginée, aperçu de ce que restaurerait chaque catégorie, restauration d'une version comme une modification locale ordinaire (jamais d'écriture dans git ; le cycle normal l'envoie). Lit par le moteur, donc derrière son plafond de requêtes. Exports : `historyAvailable`, `loadHistory`, `previewVersion`, `restoreVersion`.
- `sync-test.js` : « Tester la connexion » du dialogue : contrôle du dépôt et lecture du fichier distant, sans rien écrire ; textes de `src/sync/messages.js`. Export : `testSync`.
- `init.js` : chargement des données, observateurs `watch` qui enregistrent l'état, puis `startSync()`. Export : `init`.

## Ordre des dépendances

Un module n'importe que ceux qui le précèdent ; aucun cycle (`tests/repo/imports.test.mjs`).

1. `storage`, `ids` et `format/` (feuilles : `format/` n'importe que des modules purs de `src/`), puis `state` ← `storage`, `format/`, puis `ui` ← `state` ;
2. `derived` ← `state` ; `settings` ← `state`, `derived`, `ui` ;
3. `meals` ← `state`, `derived`, `ui` ; `foods` ← `state`, `derived` ; `day` ← `state`, `derived` ;
4. `plan` ← `state`, `derived`, `ui`, `day`, `meals` (jamais l'inverse : c'est pourquoi `applyReplace` est dans `plan.js`) ; `plan-confirm` ← `state`, `ui`, `plan` ; `variants` ← `derived`, `meals` ; `improve` ← `state`, `derived`, `ui`, `variants` ;
5. `stored` ← `storage`, `state`, `format/` ; `sync-remote` ← `src/sync/`, `format/` ; `sync` ← `state`, `storage`, `ui`, `stored`, `sync-remote` ; `sync-connect` ← `state`, `storage`, `ui`, `sync`, `sync-remote` ; `sync-test` ← `sync`, `sync-remote`, `src/sync/` ; `sync-history` ← `state`, `ui`, `sync`, `sync-remote`, `format/`, `src/sync/` ; `init` ← `storage`, `state`, `derived`, `ui`, `stored`, `sync`.

Seuls les noms listés dans la façade sont publics ; `storageAvailable`, `readKey`, `writeKey`, `removeKey`, `plain`, `applyTheme` et `readStoredUser` servent aux modules du dossier.
