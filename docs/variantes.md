# Variantes d'un repas : noms, substitution en masse, champ `court`, amélioration par une IA

Une **variante** est un repas perso ordinaire (`saveMeal`) : un repas dont un aliment est remplacé. Aucun champ « parent » ni « origine », aucune clé de stockage ajoutée (FORMAT 8). Les variantes déjà enregistrées (« Nom (variante) ») ne sont jamais renommées ni réécrites.

## Le champ `court` d'un aliment

Champ facultatif de `data/foods/*.json`, posé juste après `name` : des formes séparées par `|`. La **première** est la forme canonique, celle que `variantName` écrit dans un nom (`"riz complet|riz"`) ; les suivantes servent seulement à retrouver l'aliment dans un nom de repas existant (« Salade de riz poulet… » contient `riz`, pas `riz complet`). Absent : la seule forme est `name` (aliments perso, ingrédients internes).

- 1 à 4 formes, de 1 à 60 caractères, sans virgule (séparateur de l'export Notion), sans saut de ligne ; deux formes d'un même aliment ne sont pas égales après minuscules et accents retirés.
- Les formes canoniques sont **uniques** entre tous les aliments (sinon deux aliments s'écriraient pareil dans un nom) ; une forme non canonique peut être partagée (`lait`, `riz`, `muesli`, `gnocchis`).
- Casse naturelle : minuscules, majuscule pour un nom propre (`All-Bran`, `Saint-Nectaire`).
- Contrôle : `scripts/validate/foods.js` ; valeurs de départ : les 102 aliments du recueil. Le champ n'est ni stocké ni synchronisé ni exporté : rien à migrer.
- **Ajouter un aliment au recueil** : renseigner `court` (`docs/procedures.md`). Sans lui, la variante contient le nom complet de l'aliment.

## Paramètres : `config.variants`

`nameMax` (120, longueur du champ « Nom ») et `qualifiers` (mots de cuisson qui suivent un aliment et se remplacent avec lui : durs, brouillés, poêlé(e)s, sauté(e)s, rôti(e)s, vapeur, écrasé(e), frais, fraîche, cru(e)s, mixé(e)s, garni(e)s). Contrôle : `scripts/validate/variants-config.js`. Jamais en dur dans le code.

## Nom d'une variante : `variantName` (`src/variants/name.js`)

On cherche l'aliment remplacé dans le nom du repas (formes de `court`, plus à gauche, la plus longue à égalité, mot entier, pluriel `s` ou `x` accepté) :

1. **Règle 1, remplacement** : l'aliment est dans le nom, sans article défini ou partitif juste avant : on met la forme canonique du nouveau, avec ses mots de cuisson (`config.variants.qualifiers`, deux au plus) et en conservant « d' » ou « de » (« Salade de riz et lentilles » → « Salade de pâtes complètes et lentilles »).
2. **Règle 2, précision** : un article le précède (« au », « du », « le », « de la »…) : le nom est gardé et « (nouveau à la place de ancien) » est ajouté.
3. **Règle 3, ajout** : l'aliment n'est pas dans le nom : « … avec nouveau » (ou « … et nouveau » s'il y a déjà un « avec »).
4. **Repli** : au-delà de `variants.nameMax`, « Nom d'origine (variante) » (sans le suffixe « (copie) »). La règle calculée reste signalée.

Les noms sont rendus uniques (`uniqueName`, `nameTaken` : sans accents ni casse) : « … 2 », « … 3 ». Les tables 4.3 et 4.4 des specs sont reprises telles quelles dans `tests/variants/name.test.mjs` et `bulk.test.mjs`.

## Substitution en masse (`src/variants/bulk.js`, `src/planner/bulk-plan.js`)

Parcours : modale « Où est-il ? » → « Substituer cet aliment partout » → choix du nouvel aliment (`bulkChoose`, `SubstitutePanel` sur la quantité totale de la semaine, pastilles « hors saison » et « déjà dans N repas ») → aperçu (`bulkPreview`) → « Appliquer ».

- **Une variante par repas distinct**, réutilisée pour toutes ses occurrences (ordre de première occurrence). Quantités : celles de la recette à la portion ×1 (état de référence), convertie par `equivalentQty` (kcal, protéines ou glucides) puis arrondie par `roundQty` ; **les retouches de quantités du Planificateur n'entrent pas dans la variante** (elles sont reportées sur le planning, ci-dessous).
- **Statuts** : `ok` (cochée), `deja-present` (le repas contient déjà le nouvel aliment : décochée, activable, les deux lignes sont gardées), `impossible` (équivalence nulle : décochée, non cochable). `reuseId` : une variante de même composition existe déjà (`findIdenticalMeal`) : aucun repas créé, nom du repas existant.
- **Contenu** : catégorie, tags manuels, temps, préparation et ingrédients internes du repas d'origine ; champ « variante » vide ; note automatique « Variante de « X » : A remplacé par B. La préparation décrit le repas d'origine : adapte-la si besoin. » ; nom de `variantName`. `variantOf` est la seule façon de composer une variante : la substitution d'un repas isolé (⇄ d'une fiche) l'appelle pour sa ligne.
- **Application** (`applyBulkSubstitution`, `docs/store.md`) : crée les repas perso cochés, puis `applyBulk` remplace **par rang** chaque occurrence (jour, créneau et ordre conservés ; un rang qui ne porte plus le repas attendu n'est pas touché). Les retouches du jour sont reportées sur la variante : lignes non substituées identiques ; ligne substituée au même rapport (grammes ÷ quantité de recette) sur la nouvelle quantité, abandonnée si le rapport sort des bornes. Un seul `commitPlan` : « Annuler » défait tout le remplacement d'un coup (les variantes créées restent dans « Mes repas »).
- **Contrôle des noms** (`bulkIssues`) : non vide, au plus `nameMax`, pas déjà pris par un repas ni par une autre ligne cochée.

## Nom automatique du formulaire de repas (`src/variants/form-name.js`)

En duplication, en édition et après une substitution, le champ « Nom » suit les remplacements faits avec ⇄ tant qu'il n'a pas été modifié à la main (`nameTouched`). Chaque ligne du formulaire garde un champ local `from` (aliment de même rang du repas d'origine ; jamais enregistré) ; `swapsOf` en tire les remplacements, `formNameSuggestion` chaîne `variantName` dans l'ordre des lignes puis rend le nom unique (le repas édité est exclu). Revenir à l'aliment d'origine annule le remplacement ; un ajout, un retrait ou un changement de quantité seul ne propose rien ; en création, rien. Le nom n'est jamais recalculé à l'enregistrement. Si le nom a été saisi, le bouton « Utiliser le nom proposé : … » le réapplique.

## Améliorer avec une IA par copier-coller (`src/ai/`)

Volet facultatif de l'aperçu de substitution en masse et du formulaire de repas (création, duplication, édition, substitution). L'appli n'appelle aucun service : elle **copie un prompt**, l'utilisateur le colle dans l'IA de son choix, puis **colle la réponse**, que l'appli analyse. L'IA ne rédige que du **texte** (nom, préparation, note, tags) : aucun aliment, aucune quantité, aucun chiffre ne vient d'elle, et tous les totaux restent calculés par `resolveMeal`.

- **Prompt** (`buildPrompt`) : un seul gabarit (`TEMPLATE`), les repas en blocs `[v1]`, `[v2]`… (catégorie, ingrédients à la portion ×1 dans l'état de pesée de la fiche, nom, préparation, note, tags, et la ligne « changement » d'une substitution). Aucune donnée personnelle : ni profil, ni cible, ni calories actives (test `tests/ai/prompt.test.mjs`). Les tags proposés et leur indice viennent de `config.manualTags` et `ai.tagHints`.
- **Réponse** (`parseReply`, format `NUTRICIBLE REPAS v1`) : une ligne d'en-tête, un bloc par repas (`statut`, `nom`, `preparation`, `note`, `tags`), une ligne `FIN`. L'analyse est **tolérante** (bloc de code, gras, puces, casse, accents, guillemets, CRLF, introduction ou politesse) et **totale** (jamais d'exception). Limites dans `config.ai` (`limits`, `quantityTolerance`, `formatVersion`) ; une quantité ou des calories écrites dans la réponse sont ignorées ou signalées.
- **Réponse coupée** (pas de `FIN`) : « Réponse incomplète : N repas reçus sur M » ; ce n'est pas une erreur, rien n'est appliqué et le dernier bloc reçu n'est jamais retenu ; il faut demander la suite à l'IA.
- **Aucun champ n'est obligatoire, pour aucun repas** : le prompt donne, pour `nom`, `preparation`, `note` et `tags`, des critères « à corriger » explicites (règles 5 à 8) ; un champ qui n'en remplit aucun est omis, même pour le recopier. `statut: ameliorer` ⇔ au moins une clé écrite ; `statut: ok` ⇔ les quatre champs sont corrects. **Une clé absente signifie « inchangé »** et une clé vide est ignorée avec un avertissement ; `ok` est accepté pour tout repas et ne change rien. Seul le **bloc** d'un repas demandé par l'aperçu en masse ou le formulaire est attendu (« repas attendu absent » sinon). Décision prise après les essais réels, où des IA omettaient `nom` quand il était déjà bon (le gabarit disait à la fois « trois clés obligatoires » et « n'écris que ce que tu changes »).
- **Application** (`planPatches`, `fillDraft`) : seuls `name`, `prep`, `notes` et `tags` changent, les champs identiques au texte actuel sont écartés. Les tags de la liste sont remplacés par ceux de l'IA (les tags hors liste sont gardés). Un tag d'abats ajouté ou retiré est signalé (`touchesOffal`) : il ne joue que sur les semaines générées ensuite, jamais sur un planning déjà généré. Dans le formulaire, le nom de l'IA remplace le nom automatique et `nameTouched` passe à vrai ; rien n'est enregistré avant « Enregistrer » (ou « Appliquer » dans l'aperçu en masse).
- **Tailles** : le prompt dépend du nombre de repas (mesures dans la PR du lot C) ; il n'y a aucun plafond, la copie est toujours possible.

## Améliorer tous mes repas perso (lot D : `src/store/improve.js`, `ImproveMealsDialog.js`)

Bouton « Améliorer mes repas avec une IA » de l'onglet Repas (désactivé sans repas perso). **Aucun prompt, format ni analyse propre** : le recueil appelle la couche commune ci-dessus avec des repas **facultatifs** (l'IA répond `ok` ou `ameliorer`, dans le doute `ok`) ; le lot D ajoute l'aperçu, l'application, l'annulation et la protection des repas modifiés.

- **Repas envoyés** : tous ceux de `state.user.meals` (variantes comprises, filtres de l'onglet ignorés), jamais ceux du recueil de base, dans **un seul prompt sans plafond** (v1 à vN), triés par catégorie de `config.categories` puis par nom. Un repas dont un aliment est supprimé ou sans ingrédient résolu n'est pas envoyé : la boîte le liste avec sa raison et il n'est jamais modifié. Le prompt ne contient que les noms, préparations, notes, tags et quantités ; la boîte avertit que ce texte est copié.
- **Noms pollués** : le gabarit (règle 5, critère e) fait corriger les restes techniques d'une variante (« (variante) », « (copie) », numéro final) ; le bloc de ce repas porte une ligne « repas voisins » (noms déjà pris du recueil et des autres repas perso de même nom de base, avec leurs ingrédients) : l'IA doit proposer un nom différent de tous, qui cite l'ingrédient distinctif, sinon répondre `ok`. Le nom propre est un texte de l'IA, jamais un numéro ; si deux noms restent identiques, seul le numéro de l'application les départage (`applyPatches`).
- **Champs améliorables** : `name`, `prep`, `notes` et la liste des tags manuels (ajout et retrait) ; jamais un aliment, une quantité, la catégorie, le temps ni un chiffre. Le **tag d'abats** est proposé comme les autres (avec son indice `ai.tagHints`) : son changement est signalé dans l'aperçu (« modifie la règle des abats du Planificateur ») car il pilote les semaines générées ensuite, jamais un planning déjà généré.
- **Aperçu avant / après** : seuls les repas à changement réel ont une carte, une case chacune, cochées par défaut. Le nom « Après » est celui qui sera écrit : un nom pris (recueil, autre repas perso, repas traité plus haut) reçoit le suffixe « 2 », « 3 »… ; le premier de l'ordre d'envoi garde le nom exact.
- **Application** (`applyImprove` → `applyPatches`, `src/ai/patch.js`) : une seule écriture de `state.user.meals`, aucun repas créé ni supprimé, `id`, `items`, `internal`, `category`, `time` et `variant` inchangés. L'**empreinte** `sigOf` (`[name, prep, notes, tags]`) est relevée à la copie du prompt : un repas modifié, importé ou supprimé depuis est **ignoré et compté** (« M modifiés entre-temps, ignorés »).
- **Annulation** (`undoImprove` → `undoPatches`) : version d'avant de chaque repas modifié gardée **en mémoire de module**, jamais stockée ni synchronisée (FORMAT 8 inchangé). Le bandeau « Annuler » de l'onglet Repas restitue d'un coup les repas dont l'empreinte est encore celle d'après ; il disparaît après l'annulation, sa fermeture (✕), un nouvel enregistrement ou une suppression de repas (un `watch` efface l'annulation pour toute écriture qui ne vient pas de l'application ou de l'annulation), une nouvelle amélioration ou un rechargement.
- **Invariants D1 à D7** (specs 5.9) : totaux `resolveMeal` identiques ; seuls les quatre champs changent ; un repas `ok`, non coché, inchangé ou périmé est identique octet pour octet ; tags écrits dans `manualTags` (ceux hors liste conservés) ; aucun nom en double ; l'annulation restitue exactement ; FORMAT 8. Tests : `tests/ai/patch-invariants.test.mjs` (100 tirages), `tests/ai/improve*.test.mjs`.
- **Taille** : la capacité réelle des IA (prompt de 40 à 120 repas collé en une fois, réponse complète avec `FIN`) est une mesure à confirmer (résultats dans la PR du lot D) ; sans limite mesurée, ni plafond ni découpage.
