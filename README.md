# NutriCible

Application web **statique** (sans étape de build) dont le cœur est un **recueil de repas** pour une phase de **maintien du poids** : un budget calorique calculé chaque jour (calories actives, cheat meal) à partir de ton profil, des cibles de macros et un export CSV pour Notion.

Site : https://herbeth1u.github.io/NutriCible/. Pile : modules ES, **Vue 3** vendorisé (sans build), CSS maison, tests `node --test`.

## Confidentialité : aucune donnée personnelle dans ce dépôt

Le dépôt est **public** : aucune donnée personnelle ne doit y figurer (code, données, README, `CLAUDE.md`, tests, commentaires, messages de commit). Cela couvre l'identité, les mesures corporelles et les valeurs qui en découlent (métabolisme de base, dépense, calories actives de référence, cibles chiffrées).

- Ces informations se saisissent dans l'interface, bouton **« Mon profil »**, et sont enregistrées **uniquement dans ton navigateur** (`localStorage`). Le profil est vide par défaut.
- Le projet ne contient que du générique (formule de Mifflin-St Jeor, facteur 1,2, coefficients en g/kg, seuils). `scripts/validate-data.mjs` échoue si un champ de profil apparaît dans `data/` ; les tests n'utilisent que des profils fictifs.
- Tes données (profil compris) vont aussi dans `nutricible-sync.json`, dans ton dépôt de synchronisation : il doit rester **privé** (l'appli refuse un dépôt public).

## Utiliser l'application

### Mettre en ligne (GitHub Pages)

Fusionne la branche de travail dans `main`, puis sur GitHub : **Settings → Pages → Build and deployment → Source : Deploy from a branch**, branche `main`, dossier `/ (root)`. Le site est servi sous https://herbeth1u.github.io/NutriCible/ ; tous les chemins sont **relatifs**.

### En local

Les modules ES refusent `file://` : lance un serveur local à la racine du dépôt :

```
python -m http.server 8000
```

puis ouvre http://localhost:8000/.

### Premier lancement

Ouvre **Mon profil** (en-tête) et renseigne sexe, âge, taille, poids : tant que le profil est vide, les totaux restent affichés sans comparaison à une cible. Le curseur global de **Ma journée** (×0,5 à ×3) règle les portions, et l'onglet **Cibles et hypothèses** donne le budget de chaque jour (calories actives et case cheat meal). Détail : [docs/utilisation/premiers-pas.md](docs/utilisation/premiers-pas.md).

### Planificateur de semaine

L'onglet **Planificateur** tire au sort une semaine de repas du recueil selon les calories actives et le cheat meal de chaque jour (règles alimentaires, retouche des quantités, saison, liste de courses). Mode d'emploi : [docs/utilisation/planificateur.md](docs/utilisation/planificateur.md).

### Fiche repas et substitution

Le nom d'un repas ouvre sa fiche ; le bouton **⇄** d'un ingrédient propose des aliments proches à quantité équivalente. Détail : [docs/utilisation/fiche-repas-et-substitution.md](docs/utilisation/fiche-repas-et-substitution.md).

### Calories actives

Un jour porte des **calories actives** (total Garmin, marche comprise) et une case **cheat meal**, réglés dans « Ma journée », la semaine type et le Planificateur. Hypothèses et sources : [docs/hypotheses-et-sources.md](docs/hypotheses-et-sources.md).

## Mes données

Tes ajouts et modifications (profil, repas et aliments perso, valeurs modifiées, aliments supprimés, remplacements, « Ma journée », planning, semaine type) sont enregistrés dans le `localStorage` du navigateur sous des clés préfixées `nutricible:v1:` (le domaine GitHub Pages est partagé entre dépôts). Aucun total n'est stocké : tout est recalculé.

Un ancien format de données (1 à 7) est migré au démarrage. Pour retrouver tes données sur un autre appareil, configure la synchronisation (section suivante). Sans stockage du navigateur, l'appli reste utilisable en mémoire (un bandeau l'indique) et la synchronisation est désactivée.

## Synchronisation entre appareils

Le bouton d'état de l'en-tête (« Synchro off » tant que rien n'est réglé) garde tes données identiques sur tous tes appareils, par un **dépôt GitHub privé** à toi : l'appli y écrit un seul fichier, `nutricible-sync.json`, et le relit toutes les 20 secondes onglet visible. Rien n'est envoyé tant que tu n'as rien réglé. Les données restent dans ton navigateur : hors ligne, l'appli fonctionne et envoie les modifications au retour du réseau.

1. **Crée un dépôt privé** sur GitHub (nom au choix, visibilité **Private**) et coche **Add a README file** : un dépôt sans aucun commit refuse la première écriture. L'appli refuse tout dépôt public.
2. **Crée un jeton à permissions fines** limité à ce seul dépôt : GitHub, **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**. Donne-lui un nom (**Token name**), choisis l'**Expiration**, sous **Repository access** prends **Only select repositories** et choisis ton dépôt, puis sous **Permissions** donne **Contents** en **Read and write** (la permission **Metadata** en lecture seule s'ajoute d'elle-même). Clique **Generate token** et copie la valeur : GitHub ne l'affiche qu'une fois.
3. Dans l'appli, clique sur le bouton d'état, puis colle le **dépôt** (`propriétaire/nom-du-dépôt`, ou l'adresse du dépôt) et le **jeton** dans « Synchronisation ».
4. Clique **Tester la connexion** (elle ne modifie rien), puis **Enregistrer et synchroniser**. Le bouton passe à « Synchronisé ».

**Autre appareil** : ouvre « Synchronisation » et colle les mêmes deux valeurs (un gestionnaire de mots de passe aide). À la première connexion d'un appareil qui a déjà des données, les deux ensembles sont réunis ; en cas de désaccord sur un même élément, la version du dépôt l'emporte, et une **copie de sécurité** de l'appareil est gardée dans « Synchronisation » (**Restaurer la copie de sécurité**).

**Historique et restauration** : chaque envoi est un commit du fichier `nutricible-sync.json`, dont le message dit ce qui a changé (« Planificateur : nouvelle semaine générée », « Repas perso ajouté : … »). L'écran **Historique** liste ces versions et en restaure ce que tu choisis, **par catégorie** (planning de la semaine, semaine type, « Ma journée », profil, repas perso, aliments perso, modifications du recueil). Il demande que la synchronisation soit réglée. Ouvre-le par **Historique** dans l'onglet Planificateur (à côté d'« Annuler ») ou par **Historique…** dans « Synchronisation » ; choisis la ligne d'avant l'erreur, coche les catégories, puis **Restaurer la sélection**. Une restauration est une modification ordinaire : elle ajoute un commit, rien n'est effacé de l'historique. Les envois faits avant l'historique s'affichent comme « Synchronisation (ancienne version) », sans détail dans la liste. Limite : l'historique ne se lit que dans l'onglet qui synchronise. Pas à pas : [docs/utilisation/historique.md](docs/utilisation/historique.md).

**Expiration du jeton** : GitHub te fait choisir une durée ; un jeton sans expiration est permis, sauf politique de durée maximale (d'une organisation, par exemple). À l'expiration (ou si tu révoques le jeton), le bouton passe en « Erreur synchro » (« Jeton refusé ») : tes données restent utilisables ; crée un nouveau jeton et colle-le dans « Synchronisation ».

**Sécurité** : le jeton est stocké dans le navigateur, sous l'origine du site, et n'est envoyé qu'à `api.github.com` ; il n'est jamais inclus dans les données synchronisées ni affiché après l'enregistrement. Tout script de la même origine peut le lire : n'héberge pas d'appli non fiable sous cette origine. Limite le jeton à ce seul dépôt (permission Contents) ; **Se déconnecter** le supprime de ce navigateur. Le dépôt contient ton profil et tes repas : ne le rends pas public.

## Exporter vers Notion

Le bouton **Exporter vers Notion** (en-tête) génère un CSV ; le profil n'est jamais exporté. Pour mettre à jour une base existante, réimporte le CSV avec **« Merge with CSV »**. Détail et types de colonnes : [docs/utilisation/export-notion.md](docs/utilisation/export-notion.md).

## Modifier les données

Repas, aliments et réglages sont des fichiers JSON de `data/` (détail : [docs/developpement.md](docs/developpement.md), conventions : `docs/procedures.md`). Pour demander une modification à Claude, décris-la simplement (« ajoute un dîner à base de lentilles corail ») : il fait de petits changements ciblés et relance les tests.

## Développement

```
npm run validate   # validation des données (références, listes, absence de données personnelles)
npm test           # tests (lanceur intégré de Node ≥ 20), aucune dépendance
```

Vue 3 est vendorisé dans `vendor/` (sans CDN) ; les workflows GitHub Actions sont dans `.github/workflows/`. Structure, vendorisation, tests et contrôles manuels : [docs/developpement.md](docs/developpement.md), `docs/architecture.md` et `docs/verifications.md`.
