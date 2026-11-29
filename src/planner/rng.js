// src/planner/rng.js — générateur pseudo-aléatoire à graine et tirages simples dans une liste.
// Entrées : une graine entière, une liste à tirer, un générateur `rng()` qui renvoie des flottants dans [0, 1[.
// Sorties : mulberry32, mixSeed (publics) ; uint, pickOne, pickWeighted, sample (internes au dossier).

export const uint = (v) => (Number.isInteger(v) && v >= 0 && v <= 0xffffffff ? v : 0);

/** mulberry32 : générateur pseudo-aléatoire à graine, renvoie des flottants dans [0, 1[. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Mélange des entiers en une graine de 32 bits (graines dérivées : un jour, une régénération…). */
export function mixSeed(...parts) {
  let h = 0x811c9dc5;
  for (const p of parts) {
    h = Math.imul(h ^ (p >>> 0), 0x01000193);
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d);
    h ^= h >>> 12;
  }
  return h >>> 0;
}

export const pickOne = (rng, list) => list[Math.floor(rng() * list.length)];
/** Tirage pondéré : un seul appel au générateur ; `weight(élément)` > 0. */
export function pickWeighted(rng, list, weight) {
  const ws = list.map(weight);
  let r = rng() * ws.reduce((a, b) => a + b, 0);
  for (let i = 0; i < list.length; i += 1) {
    r -= ws[i];
    if (r < 0) return list[i];
  }
  return list[list.length - 1];
}
/** `n` éléments distincts tirés au hasard (mélange partiel de Fisher-Yates sur une copie). */
export function sample(rng, list, n) {
  const a = [...list];
  const k = Math.min(n, a.length);
  for (let i = 0; i < k; i += 1) {
    const j = i + Math.floor(rng() * (a.length - i));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, k);
}
