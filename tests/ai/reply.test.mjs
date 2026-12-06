// tests/ai/reply.test.mjs : analyse de la réponse d'une IA (parseReply) : les cas 1 à 33 de 4.6 des specs (mises en forme, réponse coupée, repas facultatifs).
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
const F3 = meal(3, false);

test('4.6 cas 1 à 10 : mises en forme tolérées (bloc de code, CRLF, gras, puces, casse, accents, espaces, lignes vides, guillemets)', () => {
  const base = reply(full('v1'), full('v2'));
  accepted(run(base, O2));                                                                                  // 1
  accepted(run(`Voici ta réponse :\n\`\`\`text\n${base}\n\`\`\`\nBonne cuisine !`, O2));                  // 2
  accepted(run(base.replaceAll('\n', '\r\n'), O2));                                                         // 3
  const bold = accepted(run(reply('[v1]\n- **nom** : Soupe\n- **Note :** Se garde.\n* preparation : Cuire.\nstatut: ameliorer', full('v2')), O2)); // 4
  assert.deepEqual([bold.replies.get('v1').nom, bold.replies.get('v1').note, bold.replies.get('v1').preparation], ['Soupe', 'Se garde.', 'Cuire.']);
  const caps = accepted(run(reply('[v1]\nStatut: Améliorer\nNom: Soupe\nPréparation : Cuire.\nNote : Bon.', full('v2')), O2)); // 5
  assert.equal(caps.replies.get('v1').preparation, 'Cuire.');
  const id = accepted(run(reply(full('v1').replace('[v1]', '**[V1]**'), full('v2')), O2));                  // 6
  assert.deepEqual([...id.replies.keys()], ['v1', 'v2']);
  assert.equal(accepted(run(reply(full('v1', { prep: 'Cuire.\n\nSaler.\n\nServir.' }), full('v2')), O2)).replies.get('v1').preparation, 'Cuire. Saler. Servir.'); // 7
  assert.equal(accepted(run(reply(full('v1').replace('nom:', 'nom :'), full('v2')), O2)).replies.get('v1').nom, 'Nom v1'); // 8
  accepted(run(`\`\`\`\n${base}\n\`\`\``, O2));                                                              // 9
  const q = accepted(run(reply(full('v1', { nom: 'Salade "maison" : version riche', prep: 'Cuire : 5 min, saler.' }), full('v2')), O2)); // 10
  assert.equal(q.replies.get('v1').nom, 'Salade "maison" : version riche');
  assert.equal(q.replies.get('v1').preparation, 'Cuire : 5 min, saler.');
});

test('4.6 cas 11 à 21 : réponse coupée, repas absent, en-têtes, nom vide ou trop long, repas en trop, doublon, statut ok sur un repas obligatoire, clé manquante', () => {
  const cut = incomplete(run([H, full('v1')].join('\n'), O2));                                              // 11 : le dernier bloc reçu n'est jamais retenu
  assert.equal(cut.replies.size, 0);
  assert.deepEqual(cut.missing, ['v1', 'v2']);
  refused(run(reply(full('v1')), O2), /\[v2\] : repas attendu absent/);                                     // 12
  for (const items of [O2, F3]) {
    refused(run(reply(full('v1')).replace(H, 'NUTRICIBLE REPAS v2'), items), /Version de format non reconnue/); // 13
    refused(run('{"v1": {"nom": "Soupe"}}', items), /Ligne d'en-tête introuvable/);                          // 14
    refused(run(reply(full('v1'), full('v1')), items), /\[v1\] : identifiant en double/);                    // 18
  }
  const emptyName = accepted(run(reply(full('v1').replace('nom: Nom v1', 'nom:'), full('v2')), O2));        // 15 (décision du lot C : clé vide = inchangé, avec avertissement)
  assert.ok(emptyName.warnings.some((w) => /\[v1\] : clé nom vide, ignorée/.test(w)));
  assert.equal(emptyName.replies.get('v1').nom, undefined);
  refused(run(reply(full('v1', { nom: 'x'.repeat(130) }), full('v2')), O2), /\[v1\] : nom trop long \(130 > 120\)/); // 16
  const extra = accepted(run(reply(full('v1'), full('v2'), full('v3')), O2));                               // 17
  assert.ok(extra.warnings.some((w) => /\[v3\] : repas absent du prompt, ignoré/.test(w)));
  assert.deepEqual([...extra.replies.keys()], ['v1', 'v2']);
  const okMandatory = accepted(run(reply('[v1]\nstatut: ok', full('v2')), O2));                             // 19 (décision du lot C : aucun champ obligatoire, « ok » accepté)
  assert.equal(patchesOf(O2, okMandatory).length, 1, 'v1 ne change rien, v2 change');
  accepted(run(reply(full('v1'), full('v2')).replace('statut: ameliorer', 'statut: ameliorer'), O2));       // 20
  // 21 (décision du lot C après l'essai réel d'une IA indépendante) : une clé absente signifie « inchangé », même sur un repas obligatoire ; une clé présente et vide reste refusée
  const noPrep = accepted(run(reply(full('v1').replace(/preparation: .*\n/, ''), full('v2')), O2));
  assert.equal(noPrep.replies.get('v1').preparation, undefined);
  const emptyPrep = accepted(run(reply(full('v1').replace(/preparation: .*\n/, 'preparation:\n'), full('v2')), O2));
  assert.ok(emptyPrep.warnings.some((w) => /\[v1\] : clé preparation vide, ignorée/.test(w)));
});

test('4.6 cas 22 à 33 : repas facultatifs (ok, ameliorer, tags, statut inconnu, champs identiques, calories et quantités)', () => {
  const r22 = accepted(run(reply('[v1]\nstatut: ok', '[v2]\nstatut: ok', '[v3]\nstatut: ok'), F3));       // 22
  assert.deepEqual([r22.errors, r22.warnings], [[], []]);
  assert.deepEqual(patchesOf(F3, r22), []);
  const r23 = accepted(run(reply('[v1]\nstatut: ok', '[v2]\nstatut: ameliorer\npreparation: Cuire 20 min.\nnote: Au frais.', '[v3]\nstatut: ameliorer\nnom: Bol de riz\ntags: Chaud, À emporter, Abats'), F3)); // 23
  const p23 = patchesOf(F3, r23);
  assert.deepEqual(p23.map((p) => p.id), ['v2', 'v3']);
  assert.deepEqual([p23[0].patch.prep, p23[0].patch.notes, p23[0].patch.name], ['Cuire 20 min.', 'Au frais.', undefined]);
  assert.equal(p23[1].patch.name, 'Bol de riz');
  assert.deepEqual(p23[1].patch.tags.add, ['Chaud', 'À emporter', 'Abats']);
  const tagsOf = (id, tags, items = F3) => { const r = accepted(run(reply(...items.map((m) => (m.id === id ? `[${id}]\nstatut: ameliorer\ntags: ${tags}` : `[${m.id}]\nstatut: ok`))), items)); return patchesOf(items, r).find((p) => p.id === id)?.patch; };
  assert.deepEqual([tagsOf('v2', 'Froid').tags.add, tagsOf('v2', 'Froid').tags.remove], [['Froid'], ['Chaud']]);  // 24
  assert.deepEqual([tagsOf('v2', 'aucun').tags.add, tagsOf('v2', 'aucun').tags.remove], [[], ['Chaud']]);       // 25
  const r26 = run(reply('[v1]\nstatut: ameliorer\ntags: Épicé', '[v2]\nstatut: ok', '[v3]\nstatut: ok'), F3);   // 26
  accepted(r26);
  assert.ok(r26.warnings.some((w) => /\[v1\] : tag « Épicé » hors liste, clé tags ignorée/.test(w)));
  assert.deepEqual(patchesOf(F3, r26), []);
  assert.equal(tagsOf('v2', 'Chaud'), undefined);                                                           // 27
  const r28 = run(reply('[v1]\nstatut: ok\nnom: Autre', '[v2]\nstatut: ok', '[v3]\nstatut: ok'), F3);       // 28
  accepted(r28);
  assert.ok(r28.warnings.some((w) => /statut ok, champs ignorés/.test(w)));
  assert.deepEqual(patchesOf(F3, r28), []);
  const r29 = accepted(run(reply('[v1]\nstatut: ameliorer', '[v2]\nstatut: ok', '[v3]\nstatut: ok'), F3));  // 29
  assert.deepEqual(patchesOf(F3, r29), []);
  const r30 = accepted(run(reply('[v1]\nstatut: ok', '[v3]\nstatut: ok'), F3));                              // 30
  assert.ok(r30.warnings.some((w) => /\[v2\] : non mentionné, considéré inchangé/.test(w)));
  assert.equal(r30.replies.get('v2').statut, 'ok');
  refused(run(reply('[v1]\nstatut: peut-être', '[v2]\nstatut: ok', '[v3]\nstatut: ok'), F3), /statut manquant ou inconnu/); // 31
  const r32 = accepted(run(reply('[v1]\nstatut: ameliorer\nnom:  repas   1 \npreparation: PRÉP 1', '[v2]\nstatut: ok', '[v3]\nstatut: ok'), F3)); // 32
  assert.deepEqual(patchesOf(F3, r32), []);
  const r33 = accepted(run(reply('[v1]\nstatut: ameliorer\npreparation: Ajouter 55 g de sauce, 200 g de riz et 0,03 kg de sel : environ 300 kcal.', '[v2]\nstatut: ok', '[v3]\nstatut: ok'), F3)); // 33
  assert.deepEqual(r33.warnings, ['[v1] : mention de calories', '[v1] : quantité inconnue 55 g']);
});
