# Vérification manuelle : liste de courses et « Où est-il ? »

Liste de contrôle de l'interface, à passer en local (`python -m http.server 8000`) avant une pull request qui touche la liste de courses ou la modale. Onglet Planificateur, profil renseigné, semaine générée. Les contrôles automatiques et la liste générale : `docs/verifications.md` ; règles : `docs/planificateur/liste-de-courses.md`.

- Le titre indique « Liste de courses · N aliments » (« 1 aliment » au singulier) et chaque type « nom · n » ; N = nombre de lignes affichées hors groupe « Ingrédients de recettes » (qui affiche son nombre à part, « N aliments + k ingrédients de recettes »).
- Sans aliment : « Aucun aliment à acheter », sans compteur ni bouton.
- Chaque ligne garde son texte et porte un bouton « Où ? » avec la pastille « k repas » (nom accessible : « Où est <aliment> cette semaine ? k repas »). Le bouton ouvre la modale « Où est « <aliment> » cette semaine ? » : sous-titre « k repas · quantité unité au total (cru) » (même nombre que la pastille, même quantité que la ligne), un tableau Jour, Repas, Créneau, kcal, Quantité, Actions, total en pied.
- Le nom du repas ouvre sa fiche ; ⇄ ouvre « Remplacer un repas » par-dessus et, une fois le repas choisi (ou la fenêtre fermée), la modale se retrouve à jour (la ligne change de repas, ou disparaît si le nouveau repas n'a pas l'aliment) ; ✕ retire le repas sans fermer la modale, la liste de courses derrière se met à jour.
- Retirer le dernier repas affiche « Cet aliment n'est plus dans aucun repas de la semaine. » et l'aliment disparaît de la liste.
- « Annuler » du Planificateur (après fermeture de la modale), puis nouveau « Où ? », retrouve le repas.
- Un repas servi deux jours a une ligne par jour.
- Un jour à portion ≠ ×1 : kcal et quantités de la modale à la portion du jour, somme des quantités = quantité de la ligne.
- Le bouton « Où ? » d'un ingrédient de recettes ouvre la modale aussi.
- Un repas retiré du planning n'y figure pas, puis y revient après « Rétablir ».
- Modale à 360 px (cartes, aucun défilement horizontal) et à 768 px.
- Clavier seul : Tab atteint « Où ? » puis chaque bouton de la modale, Entrée active, Échap ferme, le focus revient au bouton « Où ? ».
- Cibles tactiles d'au moins 44 px.
- Thèmes clair et sombre lisibles.
- « Copier la liste » : titre « (N aliments) » et types « (n) », lignes d'aliment inchangées.
