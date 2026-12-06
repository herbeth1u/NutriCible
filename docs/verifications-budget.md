# Vérification manuelle du budget de la semaine

À faire quand on touche au budget, au bilan de la semaine ou au champ de calories actives (`ActiveKcalField`) : ouvrir l'application en local et vérifier :

- **Sans profil puis avec profil** : sans profil complet, le champ de calories actives et la case cheat meal se règlent mais aucun budget ne s'affiche ; une fois le profil renseigné, le bilan de la semaine donne dépense, demande, coupe, bonus et budget de chaque jour.
- **Curseur et champ synchronisés** : déplacer le curseur met à jour le champ, saisir une valeur déplace le curseur, dans « Ma journée », dans le bilan de la semaine type et dans le Planificateur ; le pas est celui de `activity.step`.
- **Clavier** : Tab passe du champ au curseur, les flèches règlent le curseur, Entrée valide le champ ; la saisie n'est jamais refusée : le message de correction se lit au lecteur d'écran (`aria-live`).
- **Valeurs limites** : champ vidé (lu comme 0), valeur négative (ramenée à 0), 6 001 (ramené à 6 000, avec le message), valeur décimale arrondie ; aucune erreur dans la console.
- **Cheat meals de la semaine** : une semaine sans cheat meal (aucune coupe ni surplus), avec 1, avec 2 et avec 7 cheat meals (le surplus non remboursé s'affiche et la somme des budgets égale la somme des dépenses plus le non remboursé).
- **Cheat meal et calories actives** : un jour de cheat meal à 0 puis à 1 500 kcal actives (la demande devient `max(cheat.kcal, dépense)`, le surplus suit, le bonus de la veille n'est pas donné à une veille de cheat meal).
- **Rechargement** : calories actives, cheat meal et semaine type personnalisée sont conservés.
- **Synchronisation** (dépôt privé de test et jeton limité à ce dépôt) : bouton « Synchro off » tant que rien n'est réglé ; test de connexion, puis première connexion (copie de sécurité, bilan) ; une modification faite sur un appareil apparaît sur l'autre en moins d'une minute (« Ma journée », planning et semaine type compris) ; hors ligne puis retour du réseau ; jeton révoqué (« Jeton refusé ») ; dépôt public refusé ; « Se déconnecter » retire le jeton.
- **Thème sombre** : bilan, notices (surplus, non remboursé) et pastilles lisibles.
- **Mobile étroit (360 px)** : le bilan de la semaine défile dans son `table-wrap` sans élargir la page ; le champ et le curseur restent utilisables.
