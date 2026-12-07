# Développement et modification des données

## Modifier les données

Tout est dans `data/` (JSON avec `schemaVersion`, identifiants stables, aucun total stocké ; `src/data-loader.js` assemble les volumes d'après `manifest.json`) :

| Fichier | Contenu |
| --- | --- |
| `manifest.json` | ordre d'assemblage des fichiers de données ; le type ou la catégorie de chaque volume |
| `foods/` | aliments visibles, un fichier par type (valeurs pour 100 g, état de référence, coefficient cuit ÷ cru, saison et fenêtre de mois `months`, portion usuelle) |
| `internal-ingredients.json` | ingrédients internes des recettes, jamais affichés |
| `meals/` | repas du recueil, un fichier par volume de catégorie : listes de couples `[identifiant d'aliment, quantité en g]` |
| `days.json` | semaine type d'origine : 7 jours `{ label, active, cheat }` |
| `config.json` | catégories, tags, seuils de densité, règles des tags, coefficients génériques, budget de la semaine (`cheat`, `balance`, `activity`), réglages du planificateur (`planner`) |

Après toute modification : `npm run validate` (0,2 s), puis les tests ciblés du sujet touché (`node --test tests/<dossier>/<fichier>.test.mjs`). La suite complète (`npm test`, ≈ 5 min) se lance une seule fois, juste avant la pull request ; la CI la rejoue ensuite. Le détail des conventions (ajouter un repas, un aliment) est dans `docs/procedures.md`. Pour demander une modification à Claude, décris-la simplement (« ajoute un dîner à base de lentilles corail », « passe le seuil de densité des collations à 250 kcal ») : il modifie par petits changements ciblés et relance les tests.

## Commandes

```
npm run validate   # validation des données (références, listes, absence de données personnelles)
npm test           # suite complète (`node --test` via scripts/run-tests.mjs : un fichier par cœur), aucune dépendance
node --test tests/planner/batch-draw.test.mjs   # un seul fichier, pour le travail courant
```

La durée vient de quelques simulations sur beaucoup de graines (synchronisation sur 300 graines, planificateur : lots de plats, créneaux optionnels, quiches) : environ 20 à 50 s chacune, le reste de la suite est rapide. Ne les lancer seules que si le sujet est touché. Un fichier de test dure au plus 15 s seul : `npm run slow-tests` le mesure (règle et méthode de découpe : `docs/organisation-du-code.md`, « Tests lents »).

Le détail des tests et la liste de contrôle manuelle de l'interface sont dans `docs/verifications.md`.

## Vue vendorisée

Vue 3 est copié tel quel dans `vendor/vue.esm-browser.prod.js` (build ESM navigateur avec compilateur), version exacte et empreinte SHA-256 dans `vendor/VERSIONS.md`. Toute l'application importe Vue via `src/vue.js`, **sans repli CDN** : aucune requête externe, l'application démarre de la même façon hors ligne. Un test (`tests/docs.test.mjs`) vérifie que le fichier est présent et que son empreinte correspond à `VERSIONS.md`.

Pour mettre à jour ou re-vendoriser :

```
npm pack vue@3.5.44
tar -xzf vue-3.5.44.tgz package/dist/vue.esm-browser.prod.js
mkdir -p vendor && cp package/dist/vue.esm-browser.prod.js vendor/
sha256sum vendor/vue.esm-browser.prod.js   # doit correspondre à vendor/VERSIONS.md
```

## Intégration continue

Les workflows GitHub Actions sont dans `.github/workflows/` : `ci.yml` (validation et tests à chaque pull request, à chaque push dessus, et à chaque push sur `main`) et `vendor-vue.yml` (vendorisation automatique de Vue).

## Structure

```
index.html            page d'entrée (chemins relatifs uniquement)
src/main.js           démarrage
src/vue.js            point d'entrée unique de Vue
src/store.js          façade du store (réexporte src/store/)
src/store/            état, valeurs dérivées, persistance préfixée, actions de l'interface, 18 modules
src/calc/             fonctions pures, 10 modules (dont le budget de la semaine, `balance.js`) : une seule fonction de calcul (façade : src/calc.js)
src/data-loader.js    assemblage des volumes de data/ d'après data/manifest.json
src/substitute.js     substitution d'aliments (aliments proches, quantité équivalente, variante identique)
src/swap.js           remplacement d'un seul repas du planificateur (classement des repas proches)
src/season.js         fenêtres de mois des aliments, mois de référence du Planificateur (repas de saison)
src/planner.js        façade du planificateur de semaine (réexporte src/planner/)
src/planner/          planificateur de semaine, 21 modules (tirage à graine, budgets, règles, jour de cheat meal, macros de la semaine, saison, ajustements, retrait et remplacement de repas, liste de courses)
src/tweaks.js         retouches de quantités : niveaux léger et important, lecture d'un repas retouché, textes de l'infobulle
src/notion-export.js  génération du CSV
src/sync/             synchronisation entre appareils par un dépôt GitHub privé : fusion, moteur, fournisseur (index : src/sync/README.md ; détail : docs/synchronisation.md)
src/store/format/     modèle des données utilisateur : assainissement et migrations de format (index : src/store/format/README.md)
src/components/       interface Vue par domaine (index : src/components/README.md)
src/styles/           CSS maison (thèmes clair et sombre)
data/                 données : manifest.json, meals/, foods/ et fichiers de configuration (voir plus haut)
scripts/              validation des données
tests/                tests (profils fictifs uniquement) ; tests/repo/ : taille, imports, index, façades, chemins cités
docs/                 documentation par sujet (index : docs/README.md)
vendor/               dépendances vendorisées
```

Voir `LICENSE` pour la licence.
