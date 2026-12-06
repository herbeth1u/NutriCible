# Exporter vers Notion

Bouton **Exporter vers Notion** (en-tête) : un CSV (`nutricible-notion-AAAA-MM-JJ.csv`, UTF-8 avec BOM, séparateur virgule, point décimal) est généré à la volée à partir des données actuelles, repas perso compris si tu le souhaites. Les repas « ⚠ Incomplet » sont exclus et listés. Le profil n'est jamais exporté.

- **Première fois** : dans Notion, *Importer → CSV*, puis vérifier les types de colonnes : *Nom* (titre) ; *Origine*, *Catégorie*, *Densité* (sélection) ; *Aliments principaux*, *Tags* (sélection multiple) ; *Kcal*, *Protéines (g)*, *Glucides (g)*, *Lipides (g)*, *Fibres (g)*, *Temps (min)* (nombre) ; *Ingrédients*, *Préparation et variante* (texte). Vues conseillées : tableau groupé par *Catégorie*, galerie. La page Notion peut ensuite être intégrée ailleurs avec `/embed`.
- **Mises à jour** : importer à nouveau le CSV dans la base existante avec l'option **« Merge with CSV »** du menu de la base ; la fusion s'appuie sur la colonne *Nom*.
- Les noms de colonnes et les valeurs de catégories et tags restent **strictement identiques** d'un export à l'autre, sinon Notion crée des doublons. La propriété *Contextes*, supprimée de l'export, peut être retirée de la base.
