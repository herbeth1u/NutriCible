# src/ai/

Couche IA par copier-coller, commune aux lots C (variantes, formulaire de repas) et D (recueil entier) : un prompt, un format de réponse (NUTRICIBLE REPAS v1), une analyse, une fonction d'application. Fonctions pures (aucun DOM, aucun Vue, aucun stockage, aucun réseau) ; l'IA ne produit que du texte, jamais un chiffre. Règles et exemples : `docs/variantes-ia.md`.

- `format.js` : constantes du format (en-tête, clés, statuts, fin), `fold`, lecture du bloc `ai` de `config.json`, écriture d'une quantité. Exports : `fold`, `headerOf`, `END`, `KEYS`, `STATUS`, `aiConfig`, `qtyText`.
- `prompt.js` : le gabarit unique et le rendu du prompt. Exports : `TEMPLATE`, `renderBlock`, `buildPrompt`. Un item peut porter `near` (repas voisins : noms déjà pris et ingrédients) pour nettoyer un nom pollué sans doublon.
- `reply.js` : analyse totale de la réponse collée (jamais d'exception). Export : `parseReply`.
- `patch.js` : transforme une réponse analysée en changements (`name`, `prep`, `notes`, `tags` seulement), les applique à un brouillon (`fillDraft`) ou à tous les repas perso en une fois avec annulation et protection des repas modifiés entre-temps (lot D). Exports : `planPatches`, `fillDraft`, `sigOf`, `applyPatches`, `undoPatches`.

## Ordre des dépendances

`format` ← `src/variants/name.js` (`fold`) ; `prompt` et `reply` ← `format` ; `patch` ← `format`. Les magasins (`src/store/variants.js`, `src/store/improve.js`) lisent la config et les repas, puis appellent ces fonctions ; le composant `AiReplyPanel` ne connaît que le magasin.
