// src/sync/records.js — projection de l'état utilisateur en enregistrements indépendants (et retour), JSON canonique et empreinte.
// Entrées : l'objet utilisateur { profile, meals, foods, foodEdits, deletedFoods, replacements, week, day, plan } ou une Map clé → valeur.
// Sorties : toRecords, fromRecords, kindOf, isDeletable, canonical, fingerprint.

const SINGLETONS = ['profile', 'week', 'day', 'plan'];
/** Types « à suppression » : un enregistrement absent de la projection devient une pierre tombale. Nombre d'identifiants dans la clé. */
const DELETABLE = { meal: 1, food: 1, edit: 1, del: 1, repl: 2 };
const enc = encodeURIComponent;

const decode = (s) => { try { return decodeURIComponent(s); } catch { return null; } };

/** `{ kind, ids }` d'une clé (identifiants décodés), ou null si le type est inconnu ou la clé mal formée. */
function parseKey(key) {
  if (typeof key !== 'string') return null;
  if (SINGLETONS.includes(key)) return { kind: key, ids: [] };
  const [kind, ...parts] = key.split('/');
  if (!Object.hasOwn(DELETABLE, kind) || parts.length !== DELETABLE[kind]) return null;
  const ids = parts.map(decode);
  return ids.every((id) => id) ? { kind, ids } : null;
}

/** Type d'une clé : `profile`, `week`, `day`, `plan`, `meal`, `food`, `edit`, `del`, `repl` ; null pour un type inconnu de cette version. */
export const kindOf = (key) => parseKey(key)?.kind ?? null;

/** Vrai pour les types à pierre tombale (les singletons existent toujours et n'en ont jamais). */
export const isDeletable = (key) => Object.hasOwn(DELETABLE, kindOf(key) ?? '');

/**
 * Projection de l'état utilisateur : `Map` clé → valeur (une clé par singleton, repas, aliment, modification, masquage, remplacement).
 * Déterministe ; les valeurs ne sont pas copiées. Les identifiants sont encodés avec `encodeURIComponent` (le séparateur de clé est `/`).
 */
export function toRecords(user) {
  const out = new Map([['profile', user.profile ?? null], ['week', user.week ?? null], ['day', user.day ?? null], ['plan', user.plan ?? null]]);
  for (const m of user.meals ?? []) out.set(`meal/${enc(m.id)}`, m);
  for (const f of user.foods ?? []) out.set(`food/${enc(f.id)}`, f);
  for (const [id, patch] of Object.entries(user.foodEdits ?? {})) out.set(`edit/${enc(id)}`, patch);
  for (const id of user.deletedFoods ?? []) out.set(`del/${enc(id)}`, true);
  for (const [mealId, map] of Object.entries(user.replacements ?? {})) {
    for (const [foodId, by] of Object.entries(map)) out.set(`repl/${enc(mealId)}/${enc(foodId)}`, by);
  }
  return out;
}

const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const copy = (v) => (v !== null && typeof v === 'object' ? structuredClone(v) : v);

/**
 * État utilisateur d'une `Map` clé → valeur (le contraire de `toRecords`) : `meals` et `foods` triés par identifiant, `deletedFoods` par ordre
 * alphabétique (ordre des unités de code, identique sur tous les appareils). Les clés de type inconnu ou mal formées sont ignorées ; les valeurs sont
 * copiées ; une valeur de forme invalide n'est pas contrôlée ici (`sanitizeUser` s'en charge).
 */
export function fromRecords(map) {
  const user = { profile: null, meals: [], foods: [], foodEdits: {}, deletedFoods: [], replacements: {}, week: null, day: null, plan: null };
  const meals = [];
  const foods = [];
  const edits = new Map();
  const deleted = [];
  const repl = new Map();
  for (const [key, value] of map) {
    const p = parseKey(key);
    if (!p) continue;
    const [id, id2] = p.ids;
    if (p.kind === 'meal') meals.push({ id, value });
    else if (p.kind === 'food') foods.push({ id, value });
    else if (p.kind === 'edit') edits.set(id, copy(value));
    else if (p.kind === 'del') { if (value === true) deleted.push(id); }
    else if (p.kind === 'repl') repl.set(id, [...(repl.get(id) ?? []), [id2, value]]);
    else user[p.kind] = copy(value);
  }
  user.meals = meals.sort(byId).map((e) => copy(e.value));
  user.foods = foods.sort(byId).map((e) => copy(e.value));
  user.foodEdits = Object.fromEntries(edits); // fromEntries et non l'affectation : un identifiant `__proto__` reste une clé ordinaire
  user.deletedFoods = deleted.sort();
  user.replacements = Object.fromEntries([...repl].map(([mealId, pairs]) => [mealId, Object.fromEntries(pairs)]));
  return user;
}

/** JSON canonique : clés d'objets triées à tous les niveaux (ordre des unités de code), sans espace. `undefined` donne le texte `undefined`, distinct de `null`. */
export function canonical(value) {
  if (value === undefined) return 'undefined';
  if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? 'null' : canonical(v))).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null'; // fonction ou symbole : comme JSON.stringify dans un tableau
}

/** cyrb53 (53 bits) d'un texte. */
function cyrb53(str) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/** Empreinte (cyrb53 en base 36) du JSON canonique d'une valeur : deux valeurs égales donnent la même empreinte, quel que soit l'ordre des clés. */
export const fingerprint = (value) => cyrb53(canonical(value)).toString(36);
