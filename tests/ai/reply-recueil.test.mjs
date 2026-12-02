// tests/ai/reply-recueil.test.mjs : parseReply avec les repas facultatifs du recueil entier (lot D) : 120 repas (v1 à v120), réponse coupée, 500 entrées aléatoires.
// parseReply est testée par reply.test.mjs (4.6, lot C) : ici seulement son enchaînement avec le recueil.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aiConfig } from '../../src/ai/format.js';
import { parseReply } from '../../src/ai/reply.js';
import { planPatches } from '../../src/ai/patch.js';

const cfg = aiConfig(JSON.parse(readFileSync(new URL('../../data/config.json', import.meta.url), 'utf8')));
const H = 'NUTRICIBLE REPAS v1';
const lines = [{ name: 'A', qty: 200, unit: 'g' }];
const meals = (n) => Array.from({ length: n }, (_, i) => ({ id: `v${i + 1}`, mandatory: false, category: 'Dîner', lines, name: `Repas ${i + 1}`, prep: `Prép ${i + 1}`, notes: `Note ${i + 1}`, tags: [] }));
const better = (id) => `[${id}]\nstatut: ameliorer\nnom: Nouveau ${id}\npreparation: Cuire ${id}.`;
const ok = (id) => `[${id}]\nstatut: ok`;
const reply = (...blocks) => [H, ...blocks, 'FIN'].join('\n');

test('120 repas facultatifs acceptés (v1 à v120) : mélange ameliorer, ok et non mentionné (considéré ok, avec avertissement)', () => {
  const items = meals(120);
  const mixed = items.map((m, i) => (i % 3 === 0 ? better(m.id) : i % 3 === 1 ? ok(m.id) : null)).filter(Boolean);
  const r = parseReply(reply(...mixed), items, cfg);
  assert.deepEqual([r.ok, r.complete, r.errors], [true, true, []]);
  assert.equal(r.warnings.filter((w) => /non mentionné/.test(w)).length, 40);
  assert.equal(planPatches(items, r.replies, cfg).length, 40);
  const all = parseReply(reply(...items.map((m) => ok(m.id))), items, cfg);
  assert.deepEqual([...all.replies.keys()], items.map((m) => m.id));
  assert.equal(planPatches(items, all.replies, cfg).length, 0, 'tout ok : rien à améliorer');
});

test('réponse coupée (pas de FIN) sur 120 repas : incomplète, pas une erreur, le dernier bloc reçu n\'est jamais retenu, aucun changement à appliquer', () => {
  const items = meals(120);
  const r = parseReply([H, ...items.slice(0, 60).map((m) => better(m.id))].join('\n'), items, cfg);
  assert.deepEqual([r.ok, r.complete, r.errors], [false, false, []]);
  assert.equal(r.replies.size, 59);
  assert.ok(!r.replies.has('v60'));
  assert.equal(r.missing.length, 61);
});

test('500 entrées aléatoires sans exception avec des repas facultatifs', () => {
  let s = 4242;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const bits = [H, 'FIN', '[v1]', '[v2]', '[v120]', '[v121]', 'statut: ok', 'statut: ameliorer', 'statut: ?', 'nom: x', 'preparation: 200 g', 'note: 5 cal', 'tags: Chaud, Abats', 'tags: aucun', '```', '', '\u0000', '[v1] statut: ok'];
  for (let i = 0; i < 500; i += 1) {
    const items = meals(1 + Math.floor(rnd() * 120));
    const r = parseReply(Array.from({ length: Math.floor(rnd() * 16) }, () => pick(bits)).join('\n'), items, cfg);
    assert.equal(typeof r.ok, 'boolean');
    assert.ok(r.replies instanceof Map && Array.isArray(r.errors) && Array.isArray(r.missing));
    if (r.ok) assert.ok(planPatches(items, r.replies, cfg).every((p) => items.some((it) => it.id === p.id)));
  }
});
