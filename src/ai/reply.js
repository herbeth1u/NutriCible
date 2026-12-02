// src/ai/reply.js : analyse de la réponse collée d'une IA (format NUTRICIBLE REPAS, 5.6 des specs) : totale, tolérante, elle n'applique rien.
// Entrées : le texte collé, les items envoyés (`{ id, mandatory, lines:[{qty}] }`) et `{ allowedTags, limits, tolerance, formatVersion }` (voir `aiConfig`).
// Sorties : parseReply → { ok, complete, replies: Map(id → { statut, nom?, preparation?, note?, tags? }), missing, errors, warnings }. Ne lève jamais d'exception.

import { END, KEYS, STATUS, fold, headerOf } from './format.js';

const MARKS = /[*_`]/g;
const strip = (l) => l.replace(MARKS, '').trim();
const isLine = (l, word) => fold(strip(l)).replace(/\s+/g, ' ') === fold(word);
const ID_LINE = /^[\s>*_#\-•]*\[\s*(v\d+)\s*\][\s*_:]*(.*)$/i;
const KEY_LINE = /^[\s>*_\-•·]*[*_]*(\p{L}+)[*_]*\s*:\s*[*_]*\s*(.*)$/u;
const QTY = /(?<![\p{L}\d.,])(\d+(?:[.,]\d+)?)\s*(kg|g|ml|cl|l)(?![\p{L}\p{N}'’])/giu;
const FACTOR = { kg: 1000, g: 1, ml: 1, cl: 10, l: 1000 };
// Clé absente d'un repas obligatoire : le message dit quoi demander à l'IA (un nom déjà bon doit être recopié, pas omis).
const HINT = ' (repas à renseigner obligatoirement : demande à l\'IA de répéter les trois clés nom, preparation et note, en recopiant celles qui sont déjà bonnes)';
const LABEL = { nom: [`nom manquant${HINT}`, 'nom vide'], preparation: [`préparation manquante${HINT}`, 'préparation vide'], note: [`note manquante${HINT}`, 'note vide'] };
const fail = (msg) => ({ ok: false, complete: true, replies: new Map(), missing: [], errors: [msg], warnings: [] });

/** Découpe le corps (entre l'en-tête et FIN) en blocs [vN] ; les lignes de clôture de bloc de code et les en-têtes répétés sont ignorés. */
function blocksOf(body, header, warnings) {
  const blocks = [];
  let cur = null;
  let key = null;
  let preface = false;
  for (const raw of body) {
    let t = raw.trim();
    if (!t || t.startsWith('```') || isLine(t, header)) continue;
    const im = ID_LINE.exec(t);
    if (im) { cur = { id: im[1].toLowerCase(), keys: [], stray: false }; blocks.push(cur); key = null; t = im[2].trim(); if (!t) continue; }
    const km = KEY_LINE.exec(t);
    const k = km ? fold(km[1]) : null;
    if (cur && k && KEYS.includes(k)) { key = { k, v: unbold(km[2].trim()), lines: 1 }; cur.keys.push(key); }
    else if (cur && key) { key.v += ` ${t}`; key.lines += 1; }
    else if (cur) cur.stray = true;
    else preface = true;
  }
  if (preface) warnings.push('texte avant le premier bloc ignoré');
  return blocks;
}

/** « **Nom : Soupe** » : une marque de gras fermante non appariée en fin de valeur n'en fait pas partie. */
const unbold = (v) => { const m = /(\*\*|__)$/.exec(v); return m && (v.split(m[1]).length - 1) % 2 ? v.slice(0, -2).trim() : v; };
const unquote = (s) => { const m = /^(["«“])\s*([^"«»“”]*?)\s*(["»”])$/.exec(s); return m ? m[2] : s; };

/** Tags de la réponse : liste dans l'ordre de `allowedTags`, [] pour « aucun », null (avec avertissement) si un nom est hors liste. */
function tagsOf(value, allowedTags, warn) {
  const parts = value.split(/[,;]/).map((s) => s.replace(/[.*_`"]+$/g, '').trim()).filter(Boolean);
  if (parts.length === 1 && fold(parts[0]) === 'aucun') return [];
  const known = new Set(allowedTags.map(fold));
  const bad = parts.filter((p) => !known.has(fold(p)));
  if (bad.length) { warn(`tag « ${bad[0]} » hors liste, clé tags ignorée`); return null; }
  return allowedTags.filter((t) => parts.some((p) => fold(p) === fold(t)));
}

/** Un bloc → la réponse du repas ; ajoute ses erreurs et avertissements (préfixés par l'identifiant). */
function replyOf(block, item, cfg, errors, warnings) {
  const tag = `[${block.id}]`;
  const err = (m) => errors.push(`${tag} : ${m}`);
  const warn = (m) => warnings.push(`${tag} : ${m}`);
  const seen = new Set();
  const get = {};
  for (const { k, v, lines } of block.keys) {
    if (seen.has(k)) { err(`clé ${k} en double`); continue; }
    seen.add(k);
    get[k] = { v, lines };
  }
  const word = get.statut ? fold(get.statut.v).split(/[\s,;.(]/)[0] : null;
  let statut = word === 'ok' || word === 'inchange' ? STATUS.OK : word === STATUS.IMPROVE ? STATUS.IMPROVE : null;
  if (!statut && !get.statut && item.mandatory) statut = STATUS.IMPROVE;
  if (!statut) { err('statut manquant ou inconnu'); return null; }
  if (statut === STATUS.OK) {
    if (item.mandatory) err('ce repas devait être renseigné');
    else if (block.keys.some((x) => x.k !== 'statut') || block.stray) warn('statut ok, champs ignorés');
    return { statut };
  }
  const out = { statut };
  for (const k of ['nom', 'preparation', 'note']) {
    const g = get[k];
    const val = g ? (k === 'nom' ? unquote(g.v) : g.v) : '';
    if (!g || !val) {
      if (item.mandatory) err(LABEL[k][g ? 1 : 0]);
      else if (g) warn(`clé ${k} vide, ignorée`);
      continue;
    }
    if (k === 'nom' && g.lines > 1) { err('nom sur plusieurs lignes'); continue; }
    if (val.length > cfg.limits[k]) { err(`${k} trop long (${val.length} > ${cfg.limits[k]})`); continue; }
    out[k] = val;
  }
  if (get.tags) {
    if (!get.tags.v) warn('clé tags vide, ignorée');
    else { const t = tagsOf(get.tags.v, cfg.allowedTags, warn); if (t) out.tags = t; }
  }
  checkNumbers(out, item, cfg.tolerance, warn);
  return out;
}

/** Avertissements sur le texte de l'IA : calories citées, quantité (g, kg, ml, cl, l) absente des ingrédients du repas à `tolerance` près. */
function checkNumbers(out, item, tolerance, warn) {
  const known = (item.lines ?? []).map((l) => +l.qty);
  const unknown = new Set();
  let kcal = false;
  for (const text of [out.preparation, out.note]) {
    if (!text) continue;
    if (/\b(?:kcal|calories?)\b/i.test(text)) kcal = true;
    for (const m of text.matchAll(QTY)) {
      const q = parseFloat(m[1].replace(',', '.')) * FACTOR[m[2].toLowerCase()];
      if (!known.some((x) => Math.abs(x - q) <= tolerance)) unknown.add(`${m[1]} ${m[2]}`);
    }
  }
  if (kcal) warn('mention de calories');
  for (const u of unknown) warn(`quantité inconnue ${u}`);
}

function parse(text, items, cfg) {
  const header = headerOf(cfg.formatVersion);
  const lines = String(text ?? '').replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
  const hi = lines.findIndex((l) => isLine(l, header));
  if (hi < 0) return fail(lines.some((l) => fold(strip(l)).startsWith('nutricible')) ? 'Version de format non reconnue' : "Ligne d'en-tête introuvable");
  let fi = -1;
  for (let i = lines.length - 1; i > hi; i -= 1) if (isLine(lines[i], END)) { fi = i; break; }
  const complete = fi >= 0;
  const warnings = [];
  const all = blocksOf(lines.slice(hi + 1, complete ? fi : lines.length), header, warnings);
  const blocks = complete ? all : all.slice(0, -1); // sans FIN, le dernier bloc reçu est peut-être coupé : jamais retenu
  const byId = new Map(items.map((it) => [it.id.toLowerCase(), it]));
  const errors = [];
  const found = new Set();
  for (const b of blocks) {
    if (found.has(b.id)) errors.push(`[${b.id}] : identifiant en double`);
    found.add(b.id);
  }
  const matched = blocks.filter((b) => byId.has(b.id)).length;
  if ((blocks.length && !matched) || (complete && !blocks.length)) return fail('Cette réponse ne correspond pas à ce prompt');
  const replies = new Map();
  const local = complete ? { errors, warnings } : { errors: [], warnings: [] };
  const done = new Set();
  for (const b of blocks) {
    const item = byId.get(b.id);
    if (!item) { local.warnings.push(`[${b.id}] : repas absent du prompt, ignoré`); continue; }
    if (done.has(b.id)) continue;
    done.add(b.id);
    const r = replyOf(b, item, cfg, local.errors, local.warnings);
    if (r) replies.set(item.id, r);
  }
  const missing = items.filter((it) => !found.has(it.id.toLowerCase())).map((it) => it.id);
  if (complete) {
    for (const it of items) {
      if (found.has(it.id.toLowerCase())) continue;
      if (it.mandatory) errors.push(`[${it.id}] : repas attendu absent`);
      else { warnings.push(`[${it.id}] : non mentionné, considéré inchangé`); replies.set(it.id, { statut: STATUS.OK }); }
    }
  }
  const ordered = new Map(items.filter((it) => replies.has(it.id)).map((it) => [it.id, replies.get(it.id)]));
  return { ok: complete && !errors.length, complete, replies: ordered, missing, errors, warnings: errors.length ? [] : warnings };
}

/** Analyse totale : n'applique rien, ne lève jamais d'exception (dernier recours : « Analyse impossible »). */
export function parseReply(text, items, cfg) {
  try { return parse(text, items, cfg); } catch { return fail('Analyse impossible'); }
}
