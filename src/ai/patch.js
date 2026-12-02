// src/ai/patch.js : transforme une réponse analysée en changements de texte (nom, préparation, note, tags) ; jamais un aliment, une quantité ni un chiffre.
// Entrées : items envoyés `{ id, name, prep, notes, tags }`, réponses de `parseReply` et `{ allowedTags, offalTag }` (voir `aiConfig`).
// Sorties : planPatches → [{ id, patch }] avec patch = { name?, prep?, notes?, tags?: { set, add, remove }, touchesOffal } ; fillDraft (applique un patch à un brouillon) ;
// sigOf, applyPatches, undoPatches (recueil entier, lot D : application en une fois, protection des repas modifiés entre-temps, annulation). Pur : ne touche à rien.

import { nameTaken } from '../calc.js';
import { STATUS, fold } from './format.js';

const norm = (s) => fold(String(s ?? '')).replace(/\s+/g, ' ').trim();

/** Changement de tags : `set` = tags hors liste conservés puis ceux de la réponse (dans l'ordre de la liste) ; null sans différence. */
function tagsPatch(current, wanted, allowedTags) {
  const mine = current ?? [];
  const inList = mine.filter((t) => allowedTags.includes(t));
  const add = allowedTags.filter((t) => wanted.includes(t) && !inList.includes(t));
  const remove = inList.filter((t) => !wanted.includes(t));
  if (!add.length && !remove.length) return null;
  return { set: [...mine.filter((t) => !allowedTags.includes(t)), ...allowedTags.filter((t) => wanted.includes(t))], add, remove };
}

export function planPatches(items, replies, ctx) {
  const out = [];
  for (const item of items) {
    const r = replies.get(item.id);
    if (!r || r.statut !== STATUS.IMPROVE) continue;
    const patch = { touchesOffal: false };
    if (r.nom && norm(r.nom) !== norm(item.name)) patch.name = r.nom.trim();
    if (r.preparation && norm(r.preparation) !== norm(item.prep)) patch.prep = r.preparation.trim();
    if (r.note && norm(r.note) !== norm(item.notes)) patch.notes = r.note.trim();
    const tags = r.tags ? tagsPatch(item.tags, r.tags, ctx.allowedTags) : null;
    if (tags) { patch.tags = tags; patch.touchesOffal = !!ctx.offalTag && [...tags.add, ...tags.remove].includes(ctx.offalTag); }
    if (patch.name === undefined && patch.prep === undefined && patch.notes === undefined && !tags) continue;
    out.push({ id: item.id, patch });
  }
  return out;
}

/** Applique un patch à un brouillon (aperçu en masse, formulaire de repas) : remplace nom, préparation, note et tags, rien d'autre. Rend une copie. */
export function fillDraft(draft, patch) {
  const out = { ...draft };
  if (patch.name !== undefined) out.name = patch.name;
  if (patch.prep !== undefined) out.prep = patch.prep;
  if (patch.notes !== undefined) out.notes = patch.notes;
  if (patch.tags) out.tags = [...patch.tags.set];
  return out;
}

// ------------------------------------------------------------------ recueil entier (lot D, 5.9 des specs)
/** Empreinte d'un repas : `[name, prep, notes, tags]` en JSON. Relevée à la copie du prompt ; un repas dont l'empreinte a changé depuis n'est jamais écrasé. */
export const sigOf = (m) => JSON.stringify([m.name ?? '', m.prep ?? '', m.notes ?? '', [...(m.tags ?? [])]]);

/** Tags après un patch : `set` s'il existe, sinon les ajouts et retraits appliqués aux tags actuels. */
const tagsAfter = (current, t) => (t.set ? [...t.set] : [...(current ?? []).filter((x) => !t.remove.includes(x)), ...t.add.filter((x) => !(current ?? []).includes(x))]);

/**
 * Applique les patches choisis aux repas perso, sans rien muter. `patches` : `{ id, ref?, patch }` de `planPatches` (le repas est `ref ?? id`) ; `selectedIds` : identifiants des repas cochés ;
 * `sigs` : Map repas → empreinte relevée à la copie du prompt ; `ctx.baseNames` : noms des repas du recueil de base (un nom pris reçoit « 2 », « 3 »… comme `uniqueMealName`).
 * Seuls `name`, `prep`, `notes` et `tags` changent, et seulement les clés du patch. Un repas dont l'empreinte a changé (ou supprimé) est ignoré et compté dans `stale`.
 * Les repas non concernés gardent la même référence ; `before` donne la version d'avant de chaque repas modifié.
 * @returns {{ meals:object[], applied:string[], stale:string[], before:Map<string,object> }}
 */
export function applyPatches(userMeals, patches, selectedIds, sigs, ctx = {}) {
  const chosen = new Set(selectedIds ?? []);
  const byId = new Map(userMeals.map((m) => [m.id, m]));
  const names = new Map(userMeals.map((m) => [m.id, m.name]));
  const next = new Map();
  const before = new Map();
  const stale = [];
  for (const { id: pid, ref, patch } of patches) {
    const id = ref ?? pid;
    const m = byId.get(id);
    if (!chosen.has(id) || next.has(id) || stale.includes(id)) continue;
    if (!m || !sigs || sigs.get(id) !== sigOf(m)) { stale.push(id); continue; }
    const out = { ...m };
    if (patch.name !== undefined) {
      const taken = [...(ctx.baseNames ?? []), ...[...names].filter(([k]) => k !== id).map(([, v]) => v)];
      let name = patch.name;
      for (let i = 2; nameTaken(name, taken); i += 1) name = `${patch.name} ${i}`;
      out.name = name;
    }
    if (patch.prep !== undefined) out.prep = patch.prep;
    if (patch.notes !== undefined) out.notes = patch.notes;
    if (patch.tags) out.tags = tagsAfter(m.tags, patch.tags);
    if (sigOf(out) === sigOf(m)) continue; // rien de réel après les garde-fous (ex. suffixe qui redonne le nom actuel)
    names.set(id, out.name);
    next.set(id, out);
    before.set(id, m);
  }
  return { meals: userMeals.map((m) => next.get(m.id) ?? m), applied: [...next.keys()], stale, before };
}

/**
 * Annule `applyPatches` : restitue la version d'avant (`before`) des repas dont l'empreinte est encore `afterSigs` (celle d'après l'application) ; les autres
 * (modifiés ou supprimés depuis) sont ignorés. Sans rien muter ; les repas non concernés gardent leur référence.
 * @returns {{ meals:object[], restored:string[], skipped:string[] }}
 */
export function undoPatches(userMeals, before, afterSigs) {
  const restored = [];
  const skipped = [];
  const meals = userMeals.map((m) => {
    if (!before.has(m.id)) return m;
    if (afterSigs.get(m.id) !== sigOf(m)) { skipped.push(m.id); return m; }
    restored.push(m.id);
    return before.get(m.id);
  });
  for (const id of before.keys()) if (!userMeals.some((m) => m.id === id)) skipped.push(id);
  return { meals, restored, skipped };
}
