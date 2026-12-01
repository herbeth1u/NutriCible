# src/components/common/

Composants partagés par plusieurs domaines de l'interface ; aucun n'importe un composant d'un autre dossier.

- `Modal.js` : boîte de dialogue accessible (Échap, focus piégé, focus rendu à la fermeture) ; enveloppe de toutes les boîtes de dialogue.
- `Bar.js` : barre de progression vers une cible (texte et pourcentage, jamais la couleur seule).
- `Pills.js` : groupe de pastilles à bascule (OU dans le groupe, `v-model` sur un tableau).
- `TweakMark.js` : pastille « ± » d'un repas dont des quantités ont été retouchées par le planificateur (niveau lu dans `src/tweaks.js`).
- `ActiveKcalField.js` : calories actives d'un jour (champ, curseur et 4 raccourcis en kcal ; valeur lue par `src/activity.js`) ; utilisé par Cibles, Planificateur, Ma journée et Substitutions.
- `FoodPicker.js` : sélecteur d'aliments (recherche et filtre par type) parmi tous les aliments, sauf les ingrédients internes.
