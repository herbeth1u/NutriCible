# src/ai/

Couche IA par copier-coller, commune aux lots C (variantes, formulaire de repas) et D (recueil entier) : un prompt, un format de réponse (NUTRICIBLE REPAS v1), une analyse, une fonction d'application. Fonctions pures (aucun DOM, aucun Vue, aucun stockage, aucun réseau) ; l'IA ne produit que du texte, jamais un chiffre. Règles et exemples : `docs/variantes.md`.

- `format.js` : constantes du format (en-tête, clés, statuts, fin), `fold`, lecture du bloc `ai` de `config.json`, écriture d'une quantité. Exports : `fold`, `headerOf`, `END`, `KEYS`, `STATUS`, `aiConfig`, `qtyText`.
- `prompt.js` : le gabarit unique et le rendu du prompt. Exports : `TEMPLATE`, `renderBlock`, `buildPrompt`.
- `reply.js` : analyse totale de la réponse collée (jamais d'exception). Export : `parseReply`.
- `patch.js` : transforme une réponse analysée en changements (`name`, `prep`, `notes`, `tags` seulement) et les applique à un brouillon. Exports : `planPatches`, `fillDraft`.

## Ordre des dépendances

`format` ← `src/variants/name.js` (`fold`) ; `prompt` et `reply` ← `format` ; `patch` ← `format`. Le magasin (`src/store/variants.js`) lit la config et les repas, puis appelle ces fonctions ; le composant `AiReplyPanel` ne connaît que le magasin.
