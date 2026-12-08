# src/components/common/

Composants partagés par plusieurs domaines de l'interface ; aucun n'importe un composant d'un autre dossier.

- `Modal.js` : boîte de dialogue accessible (Échap, focus piégé, focus rendu à la fermeture) ; enveloppe de toutes les boîtes de dialogue.
- `Bar.js` : barre de progression vers une cible (texte et pourcentage, jamais la couleur seule).
- `Pills.js` : groupe de pastilles à bascule (OU dans le groupe, `v-model` sur un tableau).
- `TweakMark.js` : pastille « ± » d'un repas dont des quantités ont été retouchées par le planificateur (niveau lu dans `src/tweaks.js`).
- `ActiveKcalField.js` : calories actives d'un jour (champ et curseur ; valeur lue par `src/activity.js`) ; utilisé par Cibles, Planificateur, Ma journée et Substitutions.
- `AdjustSlider.js` : curseur d'ajustement de portions avec boutons « − » et « + » (pas de 0,05, bornes respectées) ; utilisé par les ajustements de la semaine et du jour du Planificateur.
- `AiReplyPanel.js` : volet repliable « Améliorer avec une IA » (copier le prompt, coller la réponse, analyser) ; utilisé par l'aperçu de substitution en masse, le formulaire de repas et la boîte « Améliorer mes repas » ; n'écrit nulle part, émet `apply` avec les changements de texte (`src/ai/`).
- `FoodPicker.js` : sélecteur d'aliments (recherche et filtre par type) parmi tous les aliments, sauf les ingrédients internes.
