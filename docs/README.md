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
- `synchronisation.md` : synchronisation entre appareils (couches, fichier distant, fusion, états, première connexion, fournisseurs, évolution du format).
- `procedures.md` : ajouter un repas, un aliment, une catégorie ; régler le planificateur ; conventions.
- `variantes.md` : variantes d'un repas (noms automatiques, substitution en masse, retouches reportées, champ `court` des aliments, amélioration par une IA en copier-coller, « Améliorer tous mes repas perso »).
- `verifications.md` : tests automatiques et liste de contrôle manuelle de l'interface, par onglet, et vérification manuelle du budget.
- `verifications-liste-de-courses.md` : liste de contrôle manuelle des compteurs de la liste de courses et de la modale « Où est-il ? ».
- `utilisation/` : mode d'emploi de l'application (planificateur, fiche repas et substitution).
