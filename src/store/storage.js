// src/store/storage.js — seul module qui touche au stockage du navigateur ; toutes les clés portent le préfixe `nutricible:v1:`.
// Entrées : une clé, une valeur sérialisable en JSON ; le stockage est détecté une fois, à l'import (absent ou refusé : l'appli reste en mémoire).
// Sorties : PREFIX, storageAvailable, readKey, writeKey (renvoie false si l'écriture est refusée ; l'appelant le note dans state.storageOk), removeKey (supprime une clé).

export const PREFIX = 'nutricible:v1:';

let storage = null;
try {
  storage = globalThis.localStorage ?? null;
  if (storage) { storage.setItem(`${PREFIX}probe`, '1'); storage.removeItem(`${PREFIX}probe`); }
} catch { storage = null; }
export const storageAvailable = !!storage;

export const readKey = (k, fallback) => {
  if (!storage) return fallback;
  try { const v = storage.getItem(PREFIX + k); return v === null ? fallback : JSON.parse(v); } catch { return fallback; }
};
export const writeKey = (k, v) => {
  if (!storage) return true;
  try { storage.setItem(PREFIX + k, JSON.stringify(v)); return true; } catch { return false; }
};
/** Supprime une clé (absente : sans effet). Renvoie false si le stockage refuse. */
export const removeKey = (k) => {
  if (!storage) return true;
  try { storage.removeItem(PREFIX + k); return true; } catch { return false; }
};
