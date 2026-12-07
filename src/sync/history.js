// src/sync/history.js — historique : différences entre deux versions du fichier, libellés en français, message de commit parlant et lecture d'un message.
// Entrées : deux dictionnaires clé → { t, v } ou { t, x: 1 } (une pierre tombale n'est pas une valeur vivante), deux plannings, une liste de libellés, un message.
// Sorties : diffRecords, planChange, describe, commitMessage, parseCommitMessage.

import { MESSAGE_MAX_LINES, SUBJECT_MAX } from './config.js';
import { fingerprint, kindOf } from './records.js';

const NAME_MAX = 60;
const VERB = { add: 'ajouté', edit: 'modifié', del: 'supprimé' };
const own = (obj, key) => (obj !== null && typeof obj === 'object' && Object.hasOwn(obj, key) ? obj[key] : undefined);
const isLive = (rec) => rec !== null && typeof rec === 'object' && !rec.x && 'v' in rec;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const squeeze = (s) => String(s).replace(/\s+/g, ' ').trim();
/** Coupe à `max` caractères (points de code) puis `…`. */
const cut = (s, max) => { const chars = Array.from(s); return chars.length > max ? `${chars.slice(0, max).join('')}…` : s; };
/** Texte d'un nom sur une seule ligne, 60 caractères au plus ; un nom vide devient `fallback`. */
const clean = (name, fallback) => cut(squeeze(typeof name === 'string' ? name : '') || squeeze(fallback), NAME_MAX);
const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
/** Identifiants décodés d'une clé (`meal/<id>`, `repl/<repas>/<aliment>`). */
const idsOf = (key) => key.split('/').slice(1).map(decode);

/** Ce que changerait le passage de `prev` à `next` : [{ key, op }] triées par clé ; `op` = add, edit ou del. Les `t` sont ignorés ; deux valeurs vivantes se comparent par empreinte. */
export function diffRecords(prev, next) {
  const keys = [...new Set([...Object.keys(prev ?? {}), ...Object.keys(next ?? {})])].sort();
  const out = [];
  for (const key of keys) {
    const a = own(prev, key);
    const b = own(next, key);
    const liveA = isLive(a);
    const liveB = isLive(b);
    if (!liveA && liveB) out.push({ key, op: 'add' });
    else if (liveA && !liveB) out.push({ key, op: 'del' });
    else if (liveA && liveB && fingerprint(a.v) !== fingerprint(b.v)) out.push({ key, op: 'edit' });
  }
  return out;
}

/** `+12 %` ou `−8 %` (signe moins U+2212) : écart à 1, arrondi à l'entier. */
function percent(v) {
  const f = typeof v === 'number' && Number.isFinite(v) ? v : 1;
  return `${f >= 1 ? '+' : '−'}${Math.abs(Math.round((f - 1) * 100))} %`;
}

const listOf = (v) => (Array.isArray(v) ? v : []);
const differs = (a, b) => fingerprint(listOf(a)) !== fingerprint(listOf(b));

/** Première différence d'un jour du planning, dans l'ordre de priorité (calories actives, cheat meal, tirage, retraits, repas, retouches, ajustement), ou null. */
function dayChange(a, b, index) {
  const x = isObj(a) ? a : {};
  const y = isObj(b) ? b : {};
  const day = clean(y.label ?? x.label, `jour ${index + 1}`).toLowerCase();
  if (x.active !== y.active) return `calories actives du ${day} modifiées`;
  if ((x.cheat === true) !== (y.cheat === true)) return `cheat meal du ${day} ${y.cheat === true ? 'ajouté' : 'retiré'}`;
  if (x.seed !== y.seed) return `${day} régénéré`;
  if (differs(x.removed, y.removed)) return listOf(y.removed).length < listOf(x.removed).length ? `repas rétabli le ${day}` : `repas retiré le ${day}`;
  if (differs(x.meals, y.meals)) return `repas remplacé le ${day}`;
  if (differs(x.tweaks, y.tweaks)) return `retouche de quantités le ${day}`;
  if (x.adjust !== y.adjust) return `ajustement du ${day} ${percent(y.adjust)}`;
  return null;
}

/** Libellés du planning (sans le préfixe « Planificateur : ») : de `a` (avant) à `b` (après), un par jour touché puis ceux de la semaine. */
export function planChange(a, b) {
  if (b === null || b === undefined) return ['semaine supprimée'];
  if (a === null || a === undefined) return ['semaine générée'];
  if (a.seed !== b.seed) return ['nouvelle semaine générée'];
  const lines = [];
  const daysA = listOf(a.days);
  const daysB = listOf(b.days);
  for (let i = 0; i < Math.min(daysA.length, daysB.length); i += 1) {
    const line = dayChange(daysA[i], daysB[i], i);
    if (line) lines.push(line);
  }
  if (a.adjust !== b.adjust) lines.push(`ajustement de la semaine ${percent(b.adjust)}`);
  if (a.month !== b.month) lines.push('mois de référence modifié');
  return lines.length ? lines : ['planning modifié'];
}

const SIMPLE = { week: 'Semaine type modifiée', day: '« Ma journée » modifiée', profile: 'Profil modifié' };

/** Libellé d'une clé autre que le planning (aucune valeur chiffrée : seuls les noms de repas et d'aliments perso y figurent). */
function textOf(key, kind, op, prev, next) {
  const [id, id2] = idsOf(key);
  const name = () => clean((op === 'del' ? own(prev, key) : own(next, key))?.v?.name, id);
  if (Object.hasOwn(SIMPLE, kind)) return SIMPLE[kind];
  if (kind === 'meal') return `Repas perso ${VERB[op]} : ${name()}`;
  if (kind === 'food') return `Aliment perso ${VERB[op]} : ${name()}`;
  if (kind === 'edit') return op === 'del' ? `Modification d'aliment du recueil annulée (${clean(null, id)})` : `Aliment du recueil modifié (${clean(null, id)})`;
  if (kind === 'del') return op === 'del' ? `Aliment du recueil rétabli (${clean(null, id)})` : `Aliment du recueil masqué (${clean(null, id)})`;
  return id2 === undefined ? null : `Remplacement d'aliment ${VERB[op]} (${clean(null, id)})`; // repl/<repas>/<aliment>
}

/** Changements de `prev` à `next` : [{ key, text }], un par clé (plusieurs pour le planning), dans l'ordre des clés. Une clé d'un type inconnu de cette version n'est pas décrite. */
export function describe(prev, next) {
  const out = [];
  for (const { key, op } of diffRecords(prev, next)) {
    const kind = kindOf(key);
    if (!kind) continue;
    if (kind === 'plan') {
      const a = isLive(own(prev, key)) ? own(prev, key).v ?? null : null;
      const b = isLive(own(next, key)) ? own(next, key).v ?? null : null;
      if (fingerprint(a) !== fingerprint(b)) for (const line of planChange(a, b)) out.push({ key, text: `Planificateur : ${line}` });
    } else {
      const text = textOf(key, kind, op, prev, next);
      if (text) out.push({ key, text });
    }
  }
  return out;
}

/** Sujet : le premier changement, suivi de `(+N−1)` quand il y en a plusieurs ; 71 caractères puis `…` au-delà de `SUBJECT_MAX`. */
function subjectOf(lines, { migratedTo, first }) {
  let subject = 'Synchronisation';
  if (first) subject = 'Premier envoi des données';
  else if (migratedTo !== null && migratedTo !== undefined) subject = `Migration du dépôt vers le format ${migratedTo}`;
  else if (lines.length === 1) [subject] = lines;
  else if (lines.length > 1) subject = `${lines[0]} (+${lines.length - 1})`;
  const chars = Array.from(subject);
  return chars.length > SUBJECT_MAX ? `${chars.slice(0, SUBJECT_MAX - 1).join('')}…` : subject;
}

/**
 * Message de commit sans la ligne « Appareil » (le fournisseur l'ajoute) : sujet, ligne vide, une puce par changement.
 * `first` (fichier lu sans aucune clé vivante) et `migratedTo` (migration du dépôt) donnent un sujet sans puce. Au plus `MESSAGE_MAX_LINES` puces :
 * au-delà, les 19 premières puis `… et <k> autres changements`.
 */
export function commitMessage(lines, { migratedTo = null, first = false } = {}) {
  const texts = listOf(lines).map(squeeze);
  const subject = subjectOf(texts, { migratedTo, first });
  if (first || (migratedTo !== null && migratedTo !== undefined) || texts.length === 0) return subject;
  const shown = texts.length > MESSAGE_MAX_LINES ? [...texts.slice(0, MESSAGE_MAX_LINES - 1), `… et ${texts.length - (MESSAGE_MAX_LINES - 1)} autres changements`] : texts;
  return `${subject}\n\n${shown.map((t) => `- ${t}`).join('\n')}`;
}

const LEGACY = /^sync (\S{8})$/;
const DEVICE = /^Appareil : (\S{8})$/;

/**
 * Lecture d'un message de commit : { subject, lines, device, legacy }. `lines` = texte des puces, `device` = les 8 caractères de la ligne « Appareil »
 * (ou null). Un message ancien `sync <appareil>` — ou vide — donne le sujet « Synchronisation (ancienne version) », aucune ligne et `legacy` vrai. Ne lève jamais.
 */
export function parseCommitMessage(message) {
  const rows = (typeof message === 'string' ? message : '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim());
  const first = rows.find((l) => l !== '') ?? '';
  const old = LEGACY.exec(first);
  if (first === '' || old) return { subject: 'Synchronisation (ancienne version)', lines: [], device: old ? old[1] : null, legacy: true };
  const body = rows.slice(rows.indexOf(first) + 1);
  const lines = body.filter((l) => l.startsWith('- ')).map((l) => l.slice(2).trim());
  const device = body.map((l) => DEVICE.exec(l)).filter(Boolean).map((m) => m[1]).pop() ?? null;
  return { subject: first, lines, device, legacy: false };
}
