// src/store/ids.js — identifiants des repas et aliments perso.
// Entrées : le préfixe du type d'élément (« meal », « food »…).
// Sorties : uid.

export const uid = (prefix) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
