# Historique et restauration

Mode d'emploi de l'écran « Historique », qui retrouve un état antérieur de tes données (une semaine remplacée par erreur, un repas perso supprimé, un profil modifié). Le détail technique est dans la section « Historique et restauration » de `docs/synchronisation.md`.

**Ce qu'il faut** : la synchronisation réglée (dépôt privé et jeton, voir le README). L'historique est celui du dépôt : chaque envoi de la synchronisation y laisse une version, avec un message qui dit ce qui a changé. Sans synchronisation, l'écran l'explique et propose d'ouvrir « Synchronisation ». Il ne se lit que dans l'onglet qui synchronise : si un autre onglet de NutriCible synchronise, l'écran te demande de l'ouvrir dans cet onglet.

## En cinq étapes

1. **Ouvrir.** Clique sur **Historique**, à côté d'« Annuler » dans l'onglet Planificateur, ou sur **Historique…** dans le dialogue « Synchronisation ». Échap ferme l'écran (ou revient à « Synchronisation » si tu viens de là).
2. **Lire la liste.** Une ligne par version, de la plus récente à la plus ancienne : la date et l'heure, le sujet du message (« Planificateur : nouvelle semaine générée », « Repas perso ajouté : … »), trois puces au plus puis « + N autres », et « cet appareil » ou « autre appareil ». « Voir plus » charge les versions plus anciennes, 50 à la fois. Les envois faits avant l'historique s'appellent « Synchronisation (ancienne version) » : ils se restaurent comme les autres, sans détail dans la liste.
3. **Choisir la ligne d'avant l'erreur.** Une ligne est l'état de tes données **juste après** sa modification. Pour retrouver l'état d'**avant** une action, ouvre la ligne qui la précède, avec **Voir et restaurer**. Plusieurs modifications rapprochées peuvent partir dans un seul envoi : la ligne les énumère toutes.
4. **Cocher les catégories.** Le panneau de la version propose une case par catégorie : planning de la semaine, semaine type, « Ma journée », profil, repas perso, aliments perso, modifications du recueil. Chacune indique le nombre de différences avec l'état actuel et les détaille (« Voir tout » déplie après cinq lignes) ; une catégorie identique à maintenant est grisée. Depuis le Planificateur, « Planning de la semaine » est déjà cochée si elle diffère.
5. **Restaurer.** **Restaurer la sélection** remet les catégories cochées dans l'état de la version et laisse tout le reste intact. Un message confirme (« Restauré : … ») ; si rien ne diffère, « Rien à restaurer ». Une restauration est une modification comme une autre : elle est synchronisée, l'état d'avant reste dans l'historique et tu peux y revenir. Pour le planning, **Annuler** défait aussi la restauration, jusqu'au rechargement de la page.

Pour les listes (repas perso, aliments perso, modifications du recueil), restaurer remet la liste telle qu'elle était dans la version : les éléments supprimés depuis reviennent, ceux créés depuis disparaissent. Restaurer le planning, lui, ne touche pas aux repas.

## Cas fréquent : « J'ai généré une semaine par erreur »

1. Si tu viens de remplacer la semaine et que la page n'a pas été rechargée, **Annuler** suffit.
2. Sinon, ouvre le Planificateur et clique sur **Historique**. La ligne « Planificateur : nouvelle semaine générée » est celle qui a écrasé ta semaine.
3. Ouvre la ligne **juste en dessous** (plus ancienne) avec **Voir et restaurer** : « Planning de la semaine » est déjà cochée.
4. Clique sur **Restaurer la sélection**. Ta semaine est de retour, la liste de courses se recalcule, et la semaine remplacée reste dans l'historique.

Pour éviter l'erreur, quand une semaine existe, « Générer une nouvelle semaine », « Semaine type » et « Regénérer ce jour » demandent d'abord confirmation (voir `docs/utilisation/planificateur.md`).

## Si l'écran ne s'ouvre pas comme prévu

- **Texte sur le dépôt privé de synchronisation** : aucune synchronisation n'est réglée ; **Ouvrir Synchronisation** y mène.
- **Échec de chargement** : le message dit la cause (jeton refusé, réseau, limite de GitHub) ; **Réessayer** relance la lecture.
- **Version plus récente de NutriCible** : une version écrite par une version plus récente de l'application ne se restaure pas ; mets l'application à jour.
