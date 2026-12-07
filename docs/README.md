# docs/

Documentation par sujet. `CLAUDE.md` (à la racine) garde les règles, les invariants et un tableau « pour toucher à X, lis Y » ; le détail vit ici, et chaque règle n'a qu'un seul endroit.

- `organisation-du-code.md` : plafonds de taille, façades, volumes de données, contrôles automatiques, découper un fichier, ajouter un module, méthode de travail avec git.
- `architecture.md` : carte des modules de `src/`, flux de données (`data/` vers le store, les composants).
- `planificateur/` : règles du planificateur de semaine, un fichier par sujet (index dans `planificateur/README.md`).
- `budget-de-la-semaine.md` : modèle de calcul du budget de chaque jour (`balanceWeek`), invariants, paramètres, cas limites.
- `hypotheses-et-sources.md` : hypothèses validées par mesure, critères d'acceptation et sources scientifiques du modèle.
- `store.md` : état, mois du Planificateur, jour et semaine, « Ajouter à Ma journée », fiche repas, pile de boîtes de dialogue.
- `jour-et-semaine.md` : « Ma journée » et la semaine type (calories actives et cheat meal par jour), préférences, bilan de la semaine.
- `modele-de-donnees.md` : aliment, repas, règles automatiques de `config.json`, volumes et manifeste.
- `synchronisation.md` : synchronisation entre appareils (couches, fichier distant, fusion, états, première connexion, historique et restauration, fournisseurs, évolution du format).
- `procedures.md` : ajouter un repas, un aliment, une catégorie ; régler le planificateur ; conventions.
- `variantes.md` : variantes d'un repas (noms automatiques, substitution en masse, champ `court` des aliments).
- `variantes-ia.md` : amélioration par une IA en copier-coller, « Améliorer tous mes repas perso ».
- `verifications.md` : tests automatiques et accès aux listes de contrôle manuelles.
- `verifications-interface.md` : parcours manuel de l'interface.
- `verifications-budget.md` : contrôle manuel du budget de la semaine et du bilan.
- `verifications-ia.md` : contrôle manuel de l'amélioration par une IA.
- `verifications-liste-de-courses.md` : liste de contrôle manuelle des compteurs de la liste de courses et de la modale « Où est-il ? ».
- `utilisation/` : mode d'emploi de l'application, dont `utilisation/historique.md` pour l'historique et la restauration (index dans `utilisation/README.md`).
- `developpement.md` : fichiers de `data/`, commandes, vendorisation de Vue, structure du dépôt.
