# Vérification manuelle : amélioration par une IA

Listes de contrôle des deux voies d'amélioration (un repas, puis tous les repas perso) ; le fonctionnement est décrit dans `docs/variantes-ia.md`.

## Vérification manuelle : améliorer avec une IA (lot C)

- **Formulaire** (création, duplication, édition, substitution) : le volet est replié ; « Copier le prompt » est désactivé sans ingrédient ; le toast donne le nombre de caractères ; « Relire le texte à copier » montre le prompt courant, qui suit le nom, la préparation et les quantités modifiés avant la copie.
- **Réponse valide** : le formulaire est rempli (nom, préparation, note, tags), le nom automatique ne le réécrit plus, un ⇄ ultérieur non plus ; « Enregistrer » ne change que ces quatre champs et les totaux restent identiques.
- **Réponse refusée** (nom trop long, repas manquant, en-tête absent ; une clé absente ou vide et le statut `ok` sont acceptés) : champs inchangés, erreurs sous la zone ; **coupée** (sans `FIN`) : message « Réponse incomplète : N repas reçus sur M », rien d'appliqué.
- **Aperçu de substitution en masse** : volet absent sans variante à créer ; une réponse valide remplit les brouillons cochés, pastille « texte de l'IA », tags modifiables dans « Préparation, note et tags » ; tag d'abats : pastille « modifie la règle des abats du Planificateur » ; « Appliquer » crée les variantes.
- **360 px** : le volet, la zone de réponse et les pastilles restent lisibles sans défilement horizontal de la page ; clavier seul (Tab, Entrée, Échap).
- **Essai réel dans au moins 3 IA** : coller le prompt (3 repas, puis une semaine de variantes) et noter pour chacune : réponse acceptée du premier coup ou non, erreurs rencontrées, mises en forme non prévues. Mesure à confirmer, pas un critère bloquant.

## Vérification manuelle : améliorer tous mes repas (lot D)

- **Bouton** : désactivé sans repas perso (`title` « Aucun repas perso à améliorer ») ; sinon la boîte annonce « N repas perso seront envoyés dans un seul prompt », liste repliable des repas non envoyés (aliment supprimé, aucun ingrédient) et avertissement de confidentialité.
- **120 repas perso fictifs en un seul prompt** : « Copier le prompt » (toast avec le nombre de caractères), puis une réponse **tout `ok`** : « Aucun repas à améliorer », rien ne change, pas de bandeau ; une réponse **mixte** : aperçu limité aux repas à changement réel, en-tête « N repas à améliorer sur M envoyés ; K inchangés ».
- **Réponse coupée** (sans `FIN`) : « Réponse incomplète : N repas reçus sur M », aucun aperçu, rien d'appliqué ; réponse refusée : erreurs sous la zone, aperçu précédent effacé.
- **Aperçu** : colonnes « Avant » / « Après » (empilées à 360 px), tags « + » et « − », pastille « texte de l'IA » ; **tag d'abats** proposé : pastille « modifie la règle des abats du Planificateur » ; « Tout cocher », « Tout décocher », case décochée : le repas n'est pas modifié, « Appliquer (N) » désactivé à 0.
- **Repas modifié pendant l'aperçu** (le modifier dans l'onglet après la copie du prompt) : pastille « sera ignoré », toast « M modifiés entre-temps, ignorés », texte retouché conservé.
- **Application puis « Annuler »** : bandeau « N repas améliorés. » ; « Annuler » restitue tout ; le bandeau disparaît aussi après « ✕ », après avoir enregistré ou supprimé un repas, et au rechargement (les repas restent améliorés) ; le Planificateur et « Ma journée » affichent les nouveaux noms sans changer de totaux ; le FORMAT reste 8.
- **Essai réel dans au moins 3 IA** : 10 repas déjà soignés et 5 volontairement faibles, puis un recueil de 40 et de 120 repas (environ 30 % à améliorer) ; noter la part de soignés marqués `ok`, de faibles marqués `ameliorer`, les réponses acceptées au premier collage, les réponses coupées, la justesse des tags (Abats compris) et les tags hors liste. Mesure à confirmer, pas un critère bloquant.
