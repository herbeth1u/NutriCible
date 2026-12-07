## Description

<!-- Objectif de la PR en une ou deux phrases. -->

## Changements

<!-- Fichiers créés, supprimés, déplacés. Pour un découpage : « ancienne section → nouveau fichier », et le fichier d'origine (`git mv` conserve l'historique ; sinon `git blame` repart de zéro). -->

## Tests

<!-- Nombre de tests verts avant et après, et les preuves propres à la PR (empreintes, contrôles négatifs…). -->

## Liste de contrôle

- [ ] `npm run validate && npm test` sont verts
- [ ] Aucun fichier au-dessus du plafond (30 Ko ; 20 Ko pour `CLAUDE.md`), voir `docs/organisation-du-code.md`
- [ ] Aucun fichier de test au-dessus de 15 s seul (`npm run slow-tests -- <fichier>`), voir `docs/organisation-du-code.md`
- [ ] Index du dossier et doc à jour si un fichier est créé ou déplacé
- [ ] Aucune donnée personnelle (profils fictifs seulement, règle n° 1 de `CLAUDE.md`)
