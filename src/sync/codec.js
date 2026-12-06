// src/sync/codec.js — codec du fichier distant : transforme le texte juste avant l'envoi et juste après la lecture (identité en v1, crochet d'un futur chiffrement).
// Entrées : le texte du fichier (déjà sérialisé à l'envoi ; tel que lu chez le fournisseur à la lecture).
// Sorties : identityCodec = { encode, decode }, deux fonctions texte → texte.

/** Ordre d'emploi : serialize → encode → push ; pull → decode → parse. Un autre codec respecte la même forme et `decode(encode(t)) === t`. */
export const identityCodec = Object.freeze({ encode: (text) => text, decode: (text) => text });
