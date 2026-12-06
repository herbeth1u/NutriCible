// tests/ai/reply-edge.test.mjs : analyse de la réponse d'une IA (parseReply) : cas 34 à 43 de 4.6, limites et tolérance de la config, totalité (500 entrées aléatoires), essai réel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aiConfig } from '../../src/ai/format.js';
import { parseReply } from '../../src/ai/reply.js';
import { planPatches } from '../../src/ai/patch.js';

const config = JSON.parse(readFileSync(new URL('../../data/config.json', import.meta.url), 'utf8'));
const cfg = aiConfig(config);
// Repas fictifs v1 à v3 : 200 g et 30 g d'ingrédients ; v2 a le tag Chaud.
const lines = [{ name: 'A', qty: 200, unit: 'g' }, { name: 'B', qty: 30, unit: 'g' }];
const meal = (n, mandatory, extra = {}) => Array.from({ length: n }, (_, i) => ({ id: `v${i + 1}`, mandatory, category: 'Dîner', lines, name: `Repas ${i + 1}`, prep: `Prép ${i + 1}`, notes: `Note ${i + 1}`, tags: i === 1 ? ['Chaud'] : [], ...extra }));
const H = 'NUTRICIBLE REPAS v1';
const full = (id, o = {}) => [`[${id}]`, 'statut: ameliorer', `nom: ${o.nom ?? `Nom ${id}`}`, `preparation: ${o.prep ?? `Cuire ${id}.`}`, `note: ${o.note ?? `Astuce ${id}.`}`, ...(o.tags ? [`tags: ${o.tags}`] : [])].join('\n');
const reply = (...blocks) => [H, ...blocks, 'FIN'].join('\n');
const run = (text, items) => parseReply(text, items, cfg);
const msgs = (r) => [...r.errors, ...r.warnings].join(' | ');
const accepted = (r) => { assert.equal(r.ok, true, msgs(r)); assert.equal(r.complete, true); return r; };
const refused = (r, re) => { assert.equal(r.ok, false); assert.ok(r.errors.some((e) => re.test(e)), `${re} : ${JSON.stringify(r.errors)}`); return r; };
const incomplete = (r) => { assert.equal(r.ok, false); assert.equal(r.complete, false); assert.deepEqual(r.errors, [], 'une réponse coupée n\'est pas une erreur'); return r; };
const patchesOf = (items, r) => planPatches(items, r.replies, cfg);

const O2 = meal(2, true);
const O3 = meal(3, true);
const F3 = meal(3, false);

test('4.6 cas 34 à 43 : coupures, introduction et politesse, doublon, clés vides, nom sur deux lignes, longueur, mise en forme, abats, autre prompt', () => {
  const r34 = incomplete(run([H, full('v1'), full('v2'), '[v3]\nstatut: ameliorer\nnom: Bol de r'].join('\n'), O3)); // 34
  assert.deepEqual([...r34.replies.keys()], ['v1', 'v2']);
  assert.deepEqual(r34.missing, ['v3']);
  const r37 = incomplete(run([H, full('v1'), full('v2')].join('\n'), O3));                                  // 37
  assert.deepEqual([...r37.replies.keys()], ['v1']);
  assert.deepEqual(r37.missing, ['v2', 'v3']);
  const r35 = accepted(run(`Bien sûr, voici les trois repas.\n${reply('[v1]\nstatut: ok', '[v2]\nstatut: ok', '[v3]\nstatut: ok')}\nBon appétit et à bientôt !`, F3)); // 35
  assert.deepEqual([r35.errors, r35.warnings], [[], []]);
  refused(run(reply(full('v1'), full('v2'), full('v1')), O2), /\[v1\] : identifiant en double/);             // 36
  const r38 = accepted(run(reply('[v1]\nstatut: ameliorer\nnote:\npreparation: Cuire 20 min.', '[v2]\nstatut: ok', '[v3]\nstatut: ok'), F3)); // 38
  assert.ok(r38.warnings.some((w) => /\[v1\] : clé note vide, ignorée/.test(w)));
  assert.deepEqual(Object.keys(patchesOf(F3, r38)[0].patch).sort(), ['prep', 'touchesOffal']);
  refused(run(reply('[v1]\nstatut: ameliorer\nnom: Soupe\nde lentilles\npreparation: Cuire.\nnote: Bon.', full('v2')), O2), /\[v1\] : nom sur plusieurs lignes/); // 39
  refused(run(reply(full('v1', { prep: 'x'.repeat(801) }), full('v2')), O2), /preparation trop long \(801 > 800\)/); // 40
  const r41 = accepted(run('```\n**NUTRICIBLE REPAS V1**\n[V1]\n**Statut : OK**\n[v2]\nSTATUT: Améliorer\nnom: Soupe\n**FIN**\n```', F3.slice(0, 2))); // 41
  assert.deepEqual([r41.errors, r41.warnings], [[], []]);
  const r42 = accepted(run(reply(full('v1', { tags: 'Abats' }), full('v2')), O2));                         // 42
  const p42 = patchesOf(O2, r42).find((p) => p.id === 'v1').patch;
  assert.deepEqual([p42.tags.add, p42.touchesOffal], [['Abats'], true]);
  const big = Array.from({ length: 40 }, (_, i) => ({ id: `v${i + 1}`, mandatory: false, lines, name: 'n', prep: '', notes: '', tags: [] }));
  refused(run(reply(...Array.from({ length: 40 }, (_, i) => `[v${i + 41}]\nstatut: ok`)), big), /Cette réponse ne correspond pas à ce prompt/); // 43
});

test('limites de ai.limits aux bornes (nom 120 accepté, 121 refusé), tolérance de ai.quantityTolerance, version lue dans la config', () => {
  accepted(run(reply(full('v1', { nom: 'x'.repeat(120) }), full('v2')), O2));
  refused(run(reply(full('v1', { nom: 'x'.repeat(121) }), full('v2')), O2), /nom trop long \(121 > 120\)/);
  accepted(run(reply(full('v1', { prep: 'x'.repeat(800), note: 'y'.repeat(300) }), full('v2')), O2));
  refused(run(reply(full('v1', { note: 'y'.repeat(301) }), full('v2')), O2), /note trop long \(301 > 300\)/);
  const withQty = (q, tolerance) => parseReply(reply(full('v1', { prep: `Ajouter ${q} g.` }), full('v2')), O2, { ...cfg, tolerance }).warnings.some((w) => /quantité inconnue/.test(w));
  assert.deepEqual([withQty('200,4', 0.5), withQty('200,6', 0.5), withQty('200,6', 1), withQty('200,4', 0)], [false, true, false, true]);
  assert.equal(parseReply(reply(full('v1'), full('v2')), O2, { ...cfg, formatVersion: 2 }).ok, false, 'en-tête v1 refusé quand la config demande v2');
});

test('parseReply ne lève jamais d\'exception : 500 entrées aléatoires (vide, très longue, caractères de contrôle, JSON, texte sans en-tête, types étranges)', () => {
  let s = 20260202;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const bits = [H, 'FIN', '[v1]', '[v2]', '[v9]', 'statut: ok', 'statut: ameliorer', 'nom: x', 'nom:', 'preparation: 12 g', 'note: 5 kcal', 'tags: Chaud, Épicé', 'tags: aucun', '```', '**', '', '   ', '{"a":[1,2,{"b":null}]}', '\u0000\u0007\u001b[31m', 'NUTRICIBLE REPAS v9', '﻿', '\r', 'é'.repeat(300), '[v1'];
  const types = [null, undefined, 42, {}, [], true];
  for (let i = 0; i < 500; i += 1) {
    const text = i % 50 === 0 ? pick(types) : i % 25 === 0 ? 'x'.repeat(200000) : Array.from({ length: Math.floor(rnd() * 14) }, () => pick(bits)).join(pick(['\n', '\r\n', ' ']));
    const items = meal(1 + Math.floor(rnd() * 3), rnd() < 0.5);
    const r = parseReply(text, items, cfg);
    assert.equal(typeof r.ok, 'boolean');
    assert.ok(r.replies instanceof Map && Array.isArray(r.errors) && Array.isArray(r.warnings) && Array.isArray(r.missing));
    if (!r.ok) assert.deepEqual(r.warnings.length && r.errors.length ? r.warnings : [], [], 'avec une erreur, aucun avertissement');
  }
  const bad = parseReply('NUTRICIBLE REPAS v1\n[v1]\nFIN', [{ id: 'v1' }], null);
  assert.deepEqual([bad.ok, bad.errors], [false, ['Analyse impossible']]);
});

test('essai réel d\'une IA indépendante : « nom » omis sur des repas obligatoires (nom déjà bon) : accepté, nom inchangé', () => {
  const noName = (id) => `[${id}]\nstatut: ameliorer\npreparation: Faire.\nnote: Note.`;
  const items = O3;
  const r = accepted(run(reply(noName('v1'), noName('v2'), noName('v3')), items));
  const patches = patchesOf(items, r);
  assert.equal(patches.length, 3);
  assert.ok(patches.every((p) => p.patch.name === undefined && p.patch.prep !== undefined && p.patch.notes !== undefined), 'seuls préparation et note changent');
  // tout absent : accepté, rien à appliquer (le statut ok reste refusé sur un repas obligatoire)
  const none = accepted(run(reply('[v1]\nstatut: ameliorer', '[v2]\nstatut: ameliorer', '[v3]\nstatut: ameliorer'), items));
  assert.equal(patchesOf(items, none).length, 0);
  accepted(run(reply('[v1]\nstatut: ok', noName('v2'), noName('v3')), items)); // « ok » accepté aussi
});
