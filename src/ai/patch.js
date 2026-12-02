// src/ai/patch.js : transforme une réponse analysée en changements de texte (nom, préparation, note, tags) ; jamais un aliment, une quantité ni un chiffre.
// Entrées : items envoyés `{ id, name, prep, notes, tags }`, réponses de `parseReply` et `{ allowedTags, offalTag }` (voir `aiConfig`).
// Sorties : planPatches → [{ id, patch }] avec patch = { name?, prep?, notes?, tags?: { set, add, remove }, touchesOffal } ; fillDraft (applique un patch à un brouillon). Pur : ne touche à rien.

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
