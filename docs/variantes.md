# Variantes d'un repas : noms, substitution en masse, champ `court`

Une **variante** est un repas perso ordinaire (`saveMeal`) : un repas dont un aliment est remplacé. Aucun champ « parent » ni « origine », aucune clé de stockage ajoutée (FORMAT 8). Les variantes déjà enregistrées (« Nom (variante) ») ne sont jamais renommées ni réécrites.

L'amélioration d'un repas ou de tous les repas perso par une IA est décrite dans `docs/variantes-ia.md`.

## Le champ `court` d'un aliment

Champ facultatif de `data/foods/*.json`, posé juste après `name` : des formes séparées par `|`. La **première** est la forme canonique, celle que `variantName` écrit dans un nom (`"riz complet|riz"`) ; les suivantes servent seulement à retrouver l'aliment dans un nom de repas existant (« Salade de riz poulet… » contient `riz`, pas `riz complet`). Absent : la seule forme est `name` (aliments perso, ingrédients internes).

- 1 à 4 formes, de 1 à 60 caractères, sans virgule (séparateur de l'export Notion), sans saut de ligne ; deux formes d'un même aliment ne sont pas égales après minuscules et accents retirés.
- Les formes canoniques sont **uniques** entre tous les aliments (sinon deux aliments s'écriraient pareil dans un nom) ; une forme non canonique peut être partagée (`lait`, `riz`, `muesli`, `gnocchis`).
- Casse naturelle : minuscules, majuscule pour un nom propre (`All-Bran`, `Saint-Nectaire`).
- Contrôle : `scripts/validate/foods.js` ; valeurs de départ : tous les aliments du recueil. Le champ n'est ni stocké ni synchronisé ni exporté : rien à migrer.
- **Ajouter un aliment au recueil** : renseigner `court` (`docs/procedures.md`). Sans lui, la variante contient le nom complet de l'aliment.

## Paramètres : `config.variants`

`nameMax` (120, longueur du champ « Nom ») et `qualifiers` (mots de cuisson qui suivent un aliment et se remplacent avec lui : durs, brouillés, poêlé(e)s, sauté(e)s, rôti(e)s, vapeur, écrasé(e), frais, fraîche, cru(e)s, mixé(e)s, garni(e)s). Contrôle : `scripts/validate/variants-config.js`. Jamais en dur dans le code.

## Nom d'une variante : `variantName` (`src/variants/name.js`)

On cherche l'aliment remplacé dans le nom du repas (formes de `court`, plus à gauche, la plus longue à égalité, mot entier, pluriel `s` ou `x` accepté) :

1. **Règle 1, remplacement** : l'aliment est dans le nom, sans article défini ou partitif juste avant : on met la forme canonique du nouveau, avec ses mots de cuisson (`config.variants.qualifiers`, deux au plus) et en conservant « d' » ou « de » (« Salade de riz et lentilles » → « Salade de pâtes complètes et lentilles »).
2. **Règle 2, précision** : un article le précède (« au », « du », « le », « de la »…) : le nom est gardé et « (nouveau à la place de ancien) » est ajouté.
3. **Règle 3, ajout** : l'aliment n'est pas dans le nom : « … avec nouveau » (ou « … et nouveau » s'il y a déjà un « avec »).
4. **Repli** : au-delà de `variants.nameMax`, « Nom d'origine (variante) » (sans le suffixe « (copie) »). La règle calculée reste signalée.

Les noms sont rendus uniques (`uniqueName`, `nameTaken` : sans accents ni casse) : « … 2 », « … 3 ». Les cas de référence (tables de noms et de substitutions) sont repris dans `tests/variants/name.test.mjs` et `bulk.test.mjs`.

## Substitution en masse (`src/variants/bulk.js`, `src/planner/bulk-plan.js`)

Parcours : modale « Où est-il ? » → « Substituer cet aliment partout » → choix du nouvel aliment (`bulkChoose`, `SubstitutePanel` sur la quantité totale de la semaine, pastilles « hors saison » et « déjà dans N repas ») → aperçu (`bulkPreview`) → « Appliquer ».

- **Une variante par repas distinct**, réutilisée pour toutes ses occurrences (ordre de première occurrence). Quantités : celles de la recette à la portion ×1 (état de référence), convertie par `equivalentQty` (kcal, protéines ou glucides) puis arrondie par `roundQty` ; **les retouches de quantités du Planificateur n'entrent pas dans la variante** (elles sont reportées sur le planning, ci-dessous).
- **Statuts** : `ok` (cochée), `deja-present` (le repas contient déjà le nouvel aliment : décochée, activable, les deux lignes sont gardées), `impossible` (équivalence nulle : décochée, non cochable). `reuseId` : une variante de même composition existe déjà (`findIdenticalMeal`) : aucun repas créé, nom du repas existant.
- **Contenu** : catégorie, tags manuels, temps, préparation et ingrédients internes du repas d'origine ; champ « variante » vide ; note automatique « Variante de « X » : A remplacé par B. La préparation décrit le repas d'origine : adapte-la si besoin. » ; nom de `variantName`. `variantOf` est la seule façon de composer une variante : la substitution d'un repas isolé (⇄ d'une fiche) l'appelle pour sa ligne.
- **Application** (`applyBulkSubstitution`, `docs/store.md`) : crée les repas perso cochés, puis `applyBulk` remplace **par rang** chaque occurrence (jour, créneau et ordre conservés ; un rang qui ne porte plus le repas attendu n'est pas touché). Les retouches du jour sont reportées sur la variante : lignes non substituées identiques ; ligne substituée au même rapport (grammes ÷ quantité de recette) sur la nouvelle quantité, abandonnée si le rapport sort des bornes. Un seul `commitPlan` : « Annuler » défait tout le remplacement d'un coup (les variantes créées restent dans « Mes repas »).
- **Contrôle des noms** (`bulkIssues`) : non vide, au plus `nameMax`, pas déjà pris par un repas ni par une autre ligne cochée.

## Nom automatique du formulaire de repas (`src/variants/form-name.js`)

En duplication, en édition et après une substitution, le champ « Nom » suit les remplacements faits avec ⇄ tant qu'il n'a pas été modifié à la main (`nameTouched`). Chaque ligne du formulaire garde un champ local `from` (aliment de même rang du repas d'origine ; jamais enregistré) ; `swapsOf` en tire les remplacements, `formNameSuggestion` chaîne `variantName` dans l'ordre des lignes puis rend le nom unique (le repas édité est exclu). Revenir à l'aliment d'origine annule le remplacement ; un ajout, un retrait ou un changement de quantité seul ne propose rien ; en création, rien. Le nom n'est jamais recalculé à l'enregistrement. Si le nom a été saisi, le bouton « Utiliser le nom proposé : … » le réapplique.
