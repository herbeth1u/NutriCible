# Variantes d'un repas : noms, substitution en masse, champ `court`

Une **variante** est un repas perso ordinaire (`saveMeal`) : un repas dont un aliment est remplacé. Aucun champ « parent » ni « origine », aucune clé de sauvegarde ajoutée (FORMAT 8). Les variantes déjà enregistrées (« Nom (variante) ») ne sont jamais renommées ni réécrites.

## Le champ `court` d'un aliment

Champ facultatif de `data/foods/*.json`, posé juste après `name` : des formes séparées par `|`. La **première** est la forme canonique, celle que `variantName` écrit dans un nom (`"riz complet|riz"`) ; les suivantes servent seulement à retrouver l'aliment dans un nom de repas existant (« Salade de riz poulet… » contient `riz`, pas `riz complet`). Absent : la seule forme est `name` (aliments perso, ingrédients internes).

- 1 à 4 formes, de 1 à 60 caractères, sans virgule (séparateur de l'export Notion), sans saut de ligne ; deux formes d'un même aliment ne sont pas égales après minuscules et accents retirés.
- Les formes canoniques sont **uniques** entre tous les aliments (sinon deux aliments s'écriraient pareil dans un nom) ; une forme non canonique peut être partagée (`lait`, `riz`, `muesli`, `gnocchis`).
- Casse naturelle : minuscules, majuscule pour un nom propre (`All-Bran`, `Saint-Nectaire`).
- Contrôle : `scripts/validate/foods.js` ; valeurs de départ : les 102 aliments du recueil. Le champ n'est ni sauvegardé ni exporté : rien à migrer.
- **Ajouter un aliment au recueil** : renseigner `court` (`docs/procedures.md`). Sans lui, la variante contient le nom complet de l'aliment.

## Paramètres : `config.variants`

`nameMax` (120, longueur du champ « Nom ») et `qualifiers` (mots de cuisson qui suivent un aliment et se remplacent avec lui : durs, brouillés, poêlé(e)s, sauté(e)s, rôti(e)s, vapeur, écrasé(e), frais, fraîche, cru(e)s, mixé(e)s, garni(e)s). Contrôle : `scripts/validate/variants-config.js`. Jamais en dur dans le code.
