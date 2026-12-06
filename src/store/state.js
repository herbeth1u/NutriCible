// src/store/state.js — l'objet `state` réactif, unique et partagé : seul endroit qui le crée.
// Entrées : les modèles vides de calc.js, format/sanitize.js et day.js ; la détection du stockage (storage.js).
// Sorties : state, plain (copie simple d'un état réactif, pour la synchronisation et l'annulation du planning).

import { reactive } from '../vue.js';
import * as C from '../calc.js';
import { emptyUser } from './format/sanitize.js';
import { emptyDay } from '../day.js';
import { storageAvailable } from './storage.js';

// Les données utilisateur du stockage (sans « Ma journée » ni le planning, qui ont leur propre clé) : voir emptyUser dans format/sanitize.js.
const emptyStored = () => { const { day, plan, ...rest } = emptyUser(); return rest; };

export const state = reactive({
  ready: false,
  error: '',
  storageOk: storageAvailable,
  base: { foods: [], internal: [], meals: [], week: [], config: null },
  user: emptyStored(),
  day: emptyDay(), // « Ma journée » : { active, cheat, global, items: [{ meal, base, own?, tweaks? }] } (voir src/day.js)
  plan: null, // planning de la semaine : { v, seed, adjust, days: [{ label, active, cheat, seed, adjust, meals: [[créneau, idRepas]], removed: [[créneau, idRepas]], tweaks? }] } (voir src/planner.js)
  planUndo: null, // un niveau d'annulation, en mémoire seulement : { plan, label }
  sync: { status: 'off', lastSyncAt: null, error: null, retryAt: null, repo: '', deviceId: '', hasCopy: false, copyAt: null, interrupted: false, otherTab: false }, // synchronisation entre appareils, publiée par src/store/sync.js (jamais le jeton)
  theme: 'auto',
  ui: { tab: 'meals', month: null, dialogs: [], dayOpen: false, filters: C.defaultFilters(), foodFilters: { q: '', types: [], seasons: [], origins: [], usage: '', sort: 'name', dir: 1 }, toast: '' },
});

export const plain = (x) => JSON.parse(JSON.stringify(x));
