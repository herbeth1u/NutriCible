// src/store/improve.js — « Améliorer mes repas avec une IA » (lot D, 5.9 des specs) : tous les repas perso, aperçu avant / après, application en une écriture, annulation en mémoire.
// Entrées : state.user.meals, les repas résolus et la config (derived.js) ; la couche IA commune (src/ai/, via variants.js : prompt, analyse) ; aucun prompt, format ni analyse propre.
// Sorties : improveItems, improveReply, improvePreview, applyImprove, undoImprove, dismissImproveUndo, improveUndo. L'annulation n'est jamais stockée ni sauvegardée.

import { ref, watch } from '../vue.js';
import { fold } from '../ai/format.js';
import { applyPatches, sigOf, undoPatches } from '../ai/patch.js';
import { state } from './state.js';
import { config, mealIdx } from './derived.js';
import { toast } from './ui.js';
import { variantBase } from '../substitute.js';
import { aiLines, aiReply } from './variants.js';

/** Dernière réponse acceptée : changements `{ id, ref, patch }`, repas envoyés (par repas) et empreintes relevées à la copie du prompt. */
const analysis = ref(null);
/** Nombre de repas que « Annuler » peut restituer (0 = aucun bandeau). */
export const improveUndo = ref(0);
let undoData = null; // { before: Map(repas → version d'avant), afterSigs: Map(repas → empreinte d'après) } ; en mémoire seulement
let writing = false; // vrai pendant une écriture venue de `applyImprove` ou `undoImprove`

const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
const clearUndo = () => { undoData = null; improveUndo.value = 0; };
// Toute autre écriture des repas perso (enregistrer, supprimer, importer, modifier un aliment) efface l'annulation : on ne restitue jamais par-dessus une modification.
watch(() => state.user.meals, () => { if (!writing) clearUndo(); }, { deep: true, flush: 'sync' });
const write = (meals) => { writing = true; try { state.user.meals = meals; } finally { writing = false; } };

const catRank = (c) => { const i = config.value.categories.indexOf(c); return i < 0 ? config.value.categories.length : i; };
const baseNames = () => state.base.meals.map((m) => m.name);
const applyCtx = () => ({ baseNames: baseNames() });


const RESIDUE = /\s\((?:copie|variante)\)(?:\s\d+)?$|\s\d+$/;
/** Clé de ressemblance d'un nom : sans suffixe technique, accents, casse ni ponctuation. */
const nameKey = (n) => fold(variantBase(n)).replace(/\s\d+$/, '').replace(/[^a-z0-9]+/g, ' ').trim();
const lineOf = (m) => aiLines({ items: m.lines.filter((l) => l.kind === 'food').map((l) => [l.id, l.qty]), internal: m.lines.filter((l) => l.kind === 'internal').map((l) => [l.id, l.qty]) });
/** Repas voisins (recueil et perso) d'un repas au nom pollué : mêmes mots une fois le reste technique ôté ; ce sont les noms déjà pris, avec leurs ingrédients. */
function neighbors(def) {
  if (!RESIDUE.test(def.name)) return undefined;
  const key = nameKey(def.name);
  const near = [...mealIdx.value.values()].filter((m) => m.id !== def.id && !m.incomplete && nameKey(m.name) === key).map((m) => ({ name: m.name, lines: lineOf(m) }));
  return near.length ? near : undefined;
}

/**
 * Les repas perso du recueil, en repas facultatifs du prompt (l'IA peut répondre `ok`), triés par catégorie de la config puis par nom ; `ref` = identifiant du repas.
 * Un repas dont un aliment est supprimé ou sans aucun ingrédient résolu n'est pas envoyé : `skipped` donne sa raison.
 * @returns {{ items:object[], skipped:{ id:string, name:string, reason:string }[] }}
 */
export function improveItems() {
  const sendable = [];
  const skipped = [];
  for (const def of state.user.meals) {
    const m = mealIdx.value.get(def.id);
    const lines = m ? lineOf(m) : [];
    if (m?.incomplete) skipped.push({ id: def.id, name: def.name, reason: 'aliment supprimé' });
    else if (!lines.length) skipped.push({ id: def.id, name: def.name, reason: 'aucun ingrédient' });
    else sendable.push({ ref: def.id, mandatory: false, category: def.category, lines, name: def.name, prep: def.prep ?? '', notes: def.notes ?? '', tags: [...(def.tags ?? [])], near: neighbors(def) });
  }
  sendable.sort((a, b) => catRank(a.category) - catRank(b.category) || fold(a.name).localeCompare(fold(b.name)) || (a.ref < b.ref ? -1 : 1));
  return { items: sendable.map((it, i) => ({ id: `v${i + 1}`, ...it })), skipped };
}

/**
 * `analyze` du volet IA : analyse la réponse collée contre les repas du prompt copié (`sent`) et garde le résultat pour l'aperçu.
 * Une réponse refusée ou incomplète efface l'aperçu et n'applique rien. Les empreintes sont celles des repas de `sent`, relevées à la copie du prompt.
 */
export function improveReply(sent, text, current = sent) {
  const r = aiReply(sent, text, current);
  analysis.value = r.ok ? { total: sent.length, patches: r.patches, sent: new Map(sent.map((it) => [it.ref, it])), sigs: new Map(sent.map((it) => [it.ref, sigOf(it)])) } : null;
  return r;
}

const FIELDS = [['name', 'Nom'], ['prep', 'Préparation'], ['notes', 'Note']];

/**
 * Aperçu avant / après de la réponse analysée, pour les repas cochés `checked` (identifiants) : seuls les repas à changement réel ont une carte.
 * Le nom « Après » est celui qui sera écrit (suffixe d'un nom pris, comme à l'application) ; `stale` = le repas a été modifié depuis la copie du prompt (il sera ignoré).
 * @returns {null | { total:number, unchanged:number, cards:object[], staleChecked:number }} null sans réponse acceptée
 */
export function improvePreview(checked = []) {
  const a = analysis.value;
  if (!a) return null;
  const on = new Set(checked);
  const res = applyPatches(state.user.meals, a.patches, on, a.sigs, applyCtx());
  const stale = new Set(state.user.meals.filter((m) => a.sigs.get(m.id) !== sigOf(m)).map((m) => m.id));
  const after = new Map(res.meals.map((m) => [m.id, m]));
  const cards = a.patches.map(({ id, ref: mealId, patch }) => {
    const item = a.sent.get(mealId);
    const done = after.get(mealId);
    const rows = FIELDS.filter(([k]) => patch[k] !== undefined).map(([k, label]) => ({ key: k, label, before: item[k] ?? '', after: k === 'name' && on.has(mealId) && res.applied.includes(mealId) ? done.name : patch[k] }));
    return { id, ref: mealId, name: item.name, rows, tagsAdd: patch.tags?.add ?? [], tagsRemove: patch.tags?.remove ?? [], touchesOffal: patch.touchesOffal, stale: stale.has(mealId) };
  });
  return { total: a.total, unchanged: a.total - cards.length, cards, staleChecked: res.stale.length };
}

/**
 * Applique les changements des repas cochés `ids` en une seule écriture de `state.user.meals` (aucun repas créé ni supprimé) ; garde en mémoire de quoi annuler.
 * Un repas modifié depuis la copie du prompt est ignoré et compté. @returns {{ applied:number, stale:number }}
 */
export function applyImprove(ids) {
  const a = analysis.value;
  if (!a) return { applied: 0, stale: 0 };
  const res = applyPatches(state.user.meals, a.patches, ids, a.sigs, applyCtx());
  const n = res.applied.length;
  if (n) {
    write(res.meals);
    undoData = { before: new Map([...res.before].map(([id, m]) => [id, JSON.parse(JSON.stringify(m))])), afterSigs: new Map(res.applied.map((id) => [id, sigOf(res.meals.find((m) => m.id === id))])) };
    improveUndo.value = n;
    analysis.value = null;
  }
  toast(`${n ? `${plural(n, 'repas amélioré', 'repas améliorés')}` : 'Aucun repas amélioré'}${res.stale.length ? `, ${plural(res.stale.length, 'modifié entre-temps', 'modifiés entre-temps')}, ignoré${res.stale.length > 1 ? 's' : ''}` : ''}`);
  return { applied: n, stale: res.stale.length };
}

/** Restitue d'un coup la version d'avant des repas dont l'empreinte est encore celle d'après l'application ; les autres sont ignorés et comptés. */
export function undoImprove() {
  if (!undoData) return { restored: 0, skipped: 0 };
  const res = undoPatches(state.user.meals, undoData.before, undoData.afterSigs);
  if (res.restored.length) write(res.meals);
  clearUndo();
  toast(`${plural(res.restored.length, 'repas restauré', 'repas restaurés')}${res.skipped.length ? `, ${plural(res.skipped.length, 'modifié depuis', 'modifiés depuis')}, ignoré${res.skipped.length > 1 ? 's' : ''}` : ''}`);
  return { restored: res.restored.length, skipped: res.skipped.length };
}

/** Ferme le bandeau « Annuler » sans rien restituer (« ✕ »). */
export const dismissImproveUndo = clearUndo;
