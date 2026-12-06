# NutriCible

Application web **statique** (sans étape de build) dont le cœur est un **recueil de repas** pour une phase de **maintien du poids** : un budget calorique calculé chaque jour (calories actives, cheat meal) à partir de ton profil, des cibles de macros et un export CSV pour Notion.

- Site : https://herbeth1u.github.io/NutriCible/ (voir « Mettre en ligne » plus bas)
- Pile : JavaScript moderne en modules ES, **Vue 3** (copie vendorisée, sans build), CSS maison, tests avec `node --test`.

## Confidentialité : aucune donnée personnelle dans ce dépôt

Le dépôt est **public**. Aucune donnée personnelle ne doit y figurer : ni dans le code, les données, la configuration, ce README, `CLAUDE.md`, les tests, les commentaires ou les messages de commit. Cela couvre l'identité, les mesures corporelles (sexe, âge, taille, poids, fourchette de poids) et les valeurs qui en découlent (métabolisme de base, dépense, calories actives de référence, cibles chiffrées).

- Ces informations se saisissent dans l'interface, bouton **« Mon profil »**, et sont enregistrées **uniquement dans ton navigateur** (`localStorage`). Le profil est vide par défaut.
- Le projet ne contient que des éléments génériques : formule de Mifflin-St Jeor, facteur 1,2, coefficients en g/kg, seuils sur les calories actives.
- `scripts/validate-data.mjs` échoue si un champ de profil apparaît dans `data/`. Les tests n'utilisent que des profils fictifs.
- La **sauvegarde JSON** de tes données inclut ton profil : ne la publie pas et ne la dépose pas dans le dépôt (`.gitignore` exclut `nutricible-sauvegarde*.json`).

## Utiliser l'application

### Mettre en ligne (GitHub Pages)

1. Fusionner la branche de travail dans `main`.
2. Sur GitHub : **Settings → Pages → Build and deployment → Source : Deploy from a branch**, branche `main`, dossier `/ (root)`.
3. Le site est servi à l'adresse https://herbeth1u.github.io/NutriCible/ (le fichier `.nojekyll` désactive Jekyll). Tous les chemins sont **relatifs** : le site vit sous le sous-chemin `/NutriCible/`.

### En local

Les modules ES ne fonctionnent pas en ouvrant `index.html` directement depuis le disque (`file://`). Lance un serveur local à la racine du dépôt :

```
python -m http.server 8000
```

puis ouvre http://localhost:8000/.

### Premier lancement

1. Ouvre **Mon profil** (en-tête) et renseigne sexe, âge, taille, poids. Facultatif : fourchette de poids cible, dépense « au repos » de ta montre Garmin (utilisée telle quelle, sans facteur d'activité).
2. Tant que le profil est vide, un bandeau t'invite à le renseigner et les totaux restent affichés sans comparaison à une cible.
3. Parcours les onglets : **Repas**, **Planificateur**, **Cibles et hypothèses**, **Substitutions et ajustements**, **Aliments**. Le panneau **Ma journée** reste accessible depuis tous les onglets.
4. Tes filtres et tris de l'onglet Repas, ceux de l'onglet Aliments, l'onglet actif et « Ma journée » sont retrouvés quand tu reviens sur la page (un compteur indique les filtres actifs).

### Ajuster les portions

Un **curseur global** (×0,5 à ×2, par pas de 0,05) règle les portions de toute une journée, dans **Ma journée**. Dans « Ma journée », le dernier changement l'emporte : un facteur réglé sur un repas lui est propre ; bouger ensuite le curseur global remet tous les repas sur ce facteur.

L'onglet **Cibles et hypothèses** donne le **budget de chaque jour** de la semaine type : tu règles les **calories actives** et la case **cheat meal** de chaque jour (le choix est enregistré dans ton navigateur, le Planificateur l'utilise pour « Semaine type » et pour les nouvelles semaines, et « Rétablir la semaine type d'origine » revient à la semaine par défaut). Le calcul (fait dans ton navigateur, à partir de ton profil) répartit le surplus du cheat meal sur la semaine et affiche ce qui reste non remboursé : voir [docs/budget-de-la-semaine.md](docs/budget-de-la-semaine.md).

### Planificateur de semaine

L'onglet **Planificateur** tire au sort une semaine de repas du recueil, selon les calories actives et le cheat meal de chaque jour : budget et facteur de portion par jour, règles alimentaires et variété, retouche des quantités, saison, remplacement d'un repas, liste de courses. Mode d'emploi complet : [docs/utilisation/planificateur.md](docs/utilisation/planificateur.md).

### Fiche repas et substitution

Le nom d'un repas ouvre sa fiche complète ; le bouton **⇄** d'une ligne d'ingrédient propose des aliments proches avec la quantité équivalente et produit un repas perso. Détail : [docs/utilisation/fiche-repas-et-substitution.md](docs/utilisation/fiche-repas-et-substitution.md).

### Calories actives

Un jour porte un nombre de **calories actives** (total du récapitulatif Garmin, marche comprise) et une case **cheat meal** : tu règles les premières avec un champ ou un curseur, dans « Ma journée », dans la semaine type et dans le Planificateur. Hypothèses et sources : [docs/hypotheses-et-sources.md](docs/hypotheses-et-sources.md).

## Mes données et la sauvegarde

Tes ajouts et modifications (profil, repas perso, aliments perso, valeurs modifiées des aliments du recueil, aliments supprimés, remplacements, « Ma journée », planning de la semaine, semaine type personnalisée) sont enregistrés dans le `localStorage` du navigateur sous des clés préfixées `nutricible:v1:` (le domaine GitHub Pages est partagé entre dépôts). Aucun total n'est stocké : tout est recalculé.

La sauvegarde JSON est au **format 8** (elle contient « Ma journée », le planning avec ses retouches de quantités, la semaine type personnalisée et les fenêtres de mois des aliments ; chaque jour porte ses calories actives et son cheat meal) ; les sauvegardes des formats 1 à 7 se restaurent toujours (migration), sans toucher à « Ma journée », au planning ni à la semaine type quand le fichier n'en contient pas, et sans retouche de quantités. Un fichier d'une version plus récente est refusé.

Pour changer d'appareil ou de navigateur : **Sauvegarde → Sauvegarder mes données (JSON)**, puis **Restaurer** sur l'autre appareil (fusion avec gestion des conflits de noms, ou remplacement complet). Si le stockage du navigateur est indisponible, l'appli reste utilisable en mémoire et un bandeau l'indique.

## Synchronisation entre appareils

Le bouton d'état de l'en-tête (« Synchro off » tant que rien n'est réglé) garde tes données identiques sur tous tes appareils, par un **dépôt GitHub privé** à toi : l'appli y écrit un seul fichier, `nutricible-sync.json`, et le relit toutes les 20 secondes onglet visible. Rien n'est envoyé tant que tu n'as rien réglé. Les données restent aussi dans ton navigateur : hors ligne, l'appli fonctionne et envoie les modifications au retour du réseau.

1. **Crée un dépôt privé** sur GitHub (nom au choix, visibilité **Private**) et coche **Add a README file** : un dépôt sans aucun commit refuse la première écriture. L'appli refuse tout dépôt public.
2. **Crée un jeton à permissions fines** limité à ce seul dépôt : GitHub, **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**. Donne-lui un nom (**Token name**), choisis l'**Expiration**, sous **Repository access** prends **Only select repositories** et choisis ton dépôt, puis sous **Permissions** donne **Contents** en **Read and write** (la permission **Metadata** en lecture seule s'ajoute d'elle-même). Clique **Generate token** et copie la valeur : GitHub ne l'affiche qu'une fois.
3. Dans l'appli, clique sur le bouton d'état, puis colle le **dépôt** (`propriétaire/nom-du-dépôt`, ou l'adresse du dépôt) et le **jeton** dans « Synchronisation ».
4. Clique **Tester la connexion** (elle ne modifie rien), puis **Enregistrer et synchroniser**. Le bouton passe à « Synchronisé ».

**Autre appareil** : ouvre « Synchronisation » et colle les mêmes deux valeurs (un gestionnaire de mots de passe aide). À la première connexion d'un appareil qui a déjà des données, les deux ensembles sont réunis ; en cas de désaccord sur un même élément, la version du dépôt l'emporte, et une **copie de sécurité** de l'appareil est gardée dans « Synchronisation » (**Restaurer la copie de sécurité**).

**Expiration du jeton** : GitHub te fait choisir une durée (**Expiration**) ; un jeton sans expiration est permis, sauf si une politique de durée maximale (par exemple d'une organisation) l'interdit. À l'expiration (ou si tu révoques le jeton), le bouton passe en « Erreur synchro » (« Jeton refusé ») : tes données restent utilisables ; crée un nouveau jeton et colle-le dans « Synchronisation ».

**Sécurité** : le jeton est stocké dans le navigateur, sous l'origine du site, et n'est envoyé qu'à `api.github.com` ; il n'est jamais inclus dans les données synchronisées ni affiché après l'enregistrement. Tout script de la même origine peut le lire : n'héberge pas d'autre appli non fiable sous la même origine. Limite le jeton à ce seul dépôt, avec la seule permission Contents ; **Se déconnecter** le supprime de ce navigateur. Le dépôt de synchronisation contient ton profil et tes repas : ne le rends pas public.

## Exporter vers Notion

Bouton **Exporter vers Notion** (en-tête) : un CSV (`nutricible-notion-AAAA-MM-JJ.csv`, UTF-8 avec BOM, séparateur virgule, point décimal) est généré à la volée à partir des données actuelles, repas perso compris si tu le souhaites. Les repas « ⚠ Incomplet » sont exclus et listés. Le profil n'est jamais exporté.

- **Première fois** : dans Notion, *Importer → CSV*, puis vérifier les types de colonnes : *Nom* (titre) ; *Origine*, *Catégorie*, *Densité* (sélection) ; *Aliments principaux*, *Tags* (sélection multiple) ; *Kcal*, *Protéines (g)*, *Glucides (g)*, *Lipides (g)*, *Fibres (g)*, *Temps (min)* (nombre) ; *Ingrédients*, *Préparation et variante* (texte). Vues conseillées : tableau groupé par *Catégorie*, galerie. La page Notion peut ensuite être intégrée ailleurs avec `/embed`.
- **Mises à jour** : importer à nouveau le CSV dans la base existante avec l'option **« Merge with CSV »** du menu de la base ; la fusion s'appuie sur la colonne *Nom*.
- Les noms de colonnes et les valeurs de catégories et tags restent **strictement identiques** d'un export à l'autre, sinon Notion crée des doublons. La propriété *Contextes*, supprimée de l'export, peut être retirée de la base.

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

Après toute modification : `npm run validate` puis `npm test`. Le détail des conventions (ajouter un repas, un aliment) est dans `docs/procedures.md`. Pour demander une modification à Claude, décris-la simplement (« ajoute un dîner à base de lentilles corail », « passe le seuil de densité des collations à 250 kcal ») : il modifie par petits changements ciblés et relance les tests.

## Développement

```
npm run validate   # validation des données (références, listes, absence de données personnelles)
npm test           # tests (lanceur intégré de Node ≥ 20), aucune dépendance
```

Le détail des tests et la liste de contrôle manuelle de l'interface sont dans `docs/verifications.md`.

### Vue vendorisée

Vue 3 est copié tel quel dans `vendor/vue.esm-browser.prod.js` (build ESM navigateur avec compilateur), version exacte et empreinte SHA-256 dans `vendor/VERSIONS.md`. Toute l'application importe Vue via `src/vue.js`, **sans repli CDN** : aucune requête externe, l'application démarre de la même façon hors ligne. Un test (`tests/docs.test.mjs`) vérifie que le fichier est présent et que son empreinte correspond à `VERSIONS.md`.

Pour mettre à jour ou re-vendoriser :

```
npm pack vue@3.5.44
tar -xzf vue-3.5.44.tgz package/dist/vue.esm-browser.prod.js
mkdir -p vendor && cp package/dist/vue.esm-browser.prod.js vendor/
sha256sum vendor/vue.esm-browser.prod.js   # doit correspondre à vendor/VERSIONS.md
```

### Intégration continue

Les workflows GitHub Actions sont dans `.github/workflows/` : `ci.yml` (validation et tests à chaque push et pull request) et `vendor-vue.yml` (vendorisation automatique de Vue).

### Structure

```
index.html            page d'entrée (chemins relatifs uniquement)
src/main.js           démarrage
src/vue.js            point d'entrée unique de Vue
src/store.js          façade du store (réexporte src/store/)
src/store/            état, valeurs dérivées, persistance préfixée, actions de l'interface, 11 modules
src/calc/             fonctions pures, 10 modules (dont le budget de la semaine, `balance.js`) : une seule fonction de calcul (façade : src/calc.js)
src/data-loader.js    assemblage des volumes de data/ d'après data/manifest.json
src/substitute.js     substitution d'aliments (aliments proches, quantité équivalente, variante identique)
src/swap.js           remplacement d'un seul repas du planificateur (classement des repas proches)
src/season.js         fenêtres de mois des aliments, mois de référence du Planificateur (repas de saison)
src/planner.js        façade du planificateur de semaine (réexporte src/planner/)
src/planner/          planificateur de semaine, 19 modules (tirage à graine, budgets, règles, jour de cheat meal, macros de la semaine, saison, ajustements, retrait et remplacement de repas, liste de courses)
src/tweaks.js         retouches de quantités : niveaux léger et important, lecture d'un repas retouché, textes de l'infobulle
src/notion-export.js  génération du CSV
src/backup/           sauvegarde, restauration, migrations, 4 modules (façade : src/backup.js)
src/components/       interface Vue par domaine (index : src/components/README.md)
src/styles/           CSS maison (thèmes clair et sombre)
data/                 données : manifest.json, meals/, foods/ et fichiers de configuration (voir plus haut)
scripts/              validation des données
tests/                tests (profils fictifs uniquement) ; tests/repo/ : taille, imports, index, façades, chemins cités
docs/                 documentation par sujet (index : docs/README.md)
vendor/               dépendances vendorisées
```

Voir `LICENSE` pour la licence.
