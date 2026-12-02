// tests/ai/improve-cases.test.mjs : cas limites du lot D côté magasin : cas 53 à 55, 60 à 62, 65 à 67, 69, 70 et 72 de la section 8 (réponses « ok », refusées ou coupées, planning, sauvegarde, 120 repas, abats).
// Outils communs : tests/ai/improve-boot.mjs (store sur stockage factice, profil FICTIF) ; `fetch` neutralisé quand il compte.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { generateWeek } from '../../src/planner.js';
import { FORMAT, parseBackup, serialize } from '../../src/backup.js';
import { addPerso, analyze, block, boot, H, json, reply } from './improve-boot.mjs';

test('cas 53 : tout « ok » : « Aucun repas à améliorer », rien ne change, pas de bandeau ; cas 54 et 55 : repas non mentionné, « ok » avec champs, « ameliorer » sans clé utile', async () => {
  const S = await boot();
  addPerso(S, 4);
  const before = json(S.state.user.meals);
  const all = analyze(S, reply('[v1]\nstatut: ok', '[v2]\nstatut: ok', '[v3]\nstatut: ok', '[v4]\nstatut: ok'));
  assert.equal(all.r.ok, true);
  assert.deepEqual([all.pv.cards.length, all.pv.total, all.pv.unchanged], [0, 4, 4]);
  assert.deepEqual(S.applyImprove([]), { applied: 0, stale: 0 });
  assert.equal(S.improveUndo.value, 0);
  assert.equal(json(S.state.user.meals), before);
  const mixed = analyze(S, reply(block('v1', { statut: 'ok', nom: 'Ignoré' }), '[v2]\nstatut: ameliorer', block('v3', { nom: 'Retenu' })));
  assert.equal(mixed.r.ok, true);
  assert.ok(mixed.r.warnings.some((w) => /v1/.test(w) && /ok/.test(w)), 'champs d\'un repas ok ignorés avec avertissement');
  assert.ok(mixed.r.warnings.some((w) => /v4/.test(w) && /non mentionné/.test(w)), 'v4 non mentionné, considéré ok');
  assert.deepEqual(mixed.pv.cards.map((c) => c.id), ['v3']);
  assert.equal(S.applyImprove(mixed.pv.cards.map((c) => c.ref)).applied, 1);
  assert.equal(S.state.user.meals.filter((m) => m.name === 'Retenu').length, 1);
});

test('cas 60 à 62 et 70 : réponse collée deux fois, d\'un autre prompt, refusée ou coupée : rien n\'est appliqué, aucun aperçu', async () => {
  const S = await boot();
  addPerso(S, 3);
  const before = json(S.state.user.meals);
  const one = reply(block('v1', { nom: 'A' }), block('v2', { nom: 'B' }), block('v3', { nom: 'C' }));
  const twice = `${one}\n${one.replace(`${H}\n`, '')}`;
  const dbl = analyze(S, twice);
  assert.equal(dbl.r.ok, false);
  assert.ok(dbl.r.errors.some((e) => /identifiant en double/.test(e)));
  assert.equal(dbl.pv, null);
  const other = analyze(S, reply(block('v90', { nom: 'X' })));
  assert.deepEqual([other.r.ok, other.r.errors.join()], [false, 'Cette réponse ne correspond pas à ce prompt']);
  const cut = analyze(S, [H, block('v1', { nom: 'A' }), block('v2', { nom: 'B' }), '[v3]\nstatut: ameliorer\nnom: C'].join('\n'));
  assert.deepEqual([cut.r.ok, cut.r.complete, cut.r.errors], [false, false, []]);
  assert.ok(cut.r.replies.size < 3 && !cut.r.replies.has('v3'), 'le dernier bloc reçu n\'est jamais retenu');
  assert.equal(S.improvePreview([]), null);
  assert.deepEqual(S.applyImprove(['x']), { applied: 0, stale: 0 });
  assert.equal(json(S.state.user.meals), before);
  const good = analyze(S, one);
  assert.equal(good.pv.cards.length, 3);
  analyze(S, '[v1]'); // une réponse refusée efface l'aperçu précédent
  assert.equal(S.improvePreview([]), null);
});

test('cas 65 et 72 : le planning, « Ma journée » et les totaux ne changent pas ; un tag d\'abats ajouté est appliqué et signalé, sans toucher à un planning déjà généré', async () => {
  const S = await boot();
  const [id] = addPerso(S, 2);
  S.state.plan = generateWeek(S.plannerCtx.value, { seed: 14 });
  S.addToDay(id);
  const planBefore = json(S.state.plan);
  const dayBefore = json(S.state.day);
  const totalsBefore = json(S.mealIdx.value.get(id).totals);
  const offal = S.config.value.planner.rules.offalTag;
  const { items, pv } = analyze(S, reply(block('v1', { nom: 'Foie sauté', tags: `Chaud, ${offal}` }), block('v2', { tags: 'aucun' })));
  const card = pv.cards.find((c) => c.id === 'v1');
  assert.deepEqual(card.tagsAdd.includes(offal), true);
  assert.equal(card.touchesOffal, true, 'signalé dans l\'aperçu');
  S.applyImprove(items.map((it) => it.ref));
  const m = S.mealIdx.value.get(items[0].ref);
  assert.equal(m.name, 'Foie sauté');
  assert.ok(m.manualTags.includes(offal), 'la règle des abats lira ce tag aux semaines générées ensuite');
  assert.equal(json(S.state.plan), planBefore, 'planning déjà généré inchangé');
  assert.equal(json(S.state.day), dayBefore, '« Ma journée » référence le repas par identifiant');
  assert.equal(json(S.mealIdx.value.get(id).totals), totalsBefore, 'totaux resolveMeal inchangés');
});

test('cas 66 : sauvegarde exportée après amélioration : FORMAT 8, mêmes clés de repas ; un fichier d\'avant le lot D s\'importe comme avant', async () => {
  const S = await boot();
  addPerso(S, 2);
  const keysBefore = Object.keys(S.state.user.meals[0]).sort();
  const old = serialize({ ...JSON.parse(json(S.state.user)) });
  const { items } = analyze(S, reply(block('v1', { nom: 'Après', prep: 'Cuire.', tags: 'Froid' }), block('v2', { note: 'Ok.' })));
  S.applyImprove(items.map((it) => it.ref));
  const file = JSON.parse(serialize(JSON.parse(json(S.state.user))));
  assert.equal(FORMAT, 8);
  assert.equal(file.format, 8);
  assert.deepEqual(Object.keys(file.data.meals[0]).sort(), keysBefore);
  assert.ok(file.data.meals.every((m) => Object.keys(m).sort().join() === keysBefore.join()));
  const back = parseBackup(old);
  assert.equal(back.ok, true);
  assert.equal(back.data.meals.length, 2);
  assert.ok(!('improve' in file.data) && !JSON.stringify(file).includes('undo'));
});

test('cas 67 : 120 repas perso : un seul prompt sans découpage, identifiants v1 à v120 ; cas 69 : aucun appel réseau, avertissement de confidentialité dans la boîte', async () => {
  const S = await boot();
  addPerso(S, 120);
  const real = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('appel réseau interdit'); };
  try {
    const { items } = S.improveItems();
    assert.equal(items.length, 120);
    const p = S.aiPrompt(items);
    assert.match(p, /Je te donne 120 repas/);
    assert.equal((p.match(/^\[v\d+\]$/gm) ?? []).length, 120 + 4);
    assert.ok(p.includes('[v120]') && !p.includes('[v121]'));
    const text = reply(...items.map((it, i) => (i % 4 === 0 ? block(it.id, { nom: `Nouveau ${it.id}` }) : `[${it.id}]\nstatut: ok`)));
    const r = analyze(S, text);
    assert.deepEqual([r.r.ok, r.pv.cards.length, r.pv.unchanged], [true, 30, 90]);
    assert.equal(S.applyImprove(r.pv.cards.map((c) => c.ref)).applied, 30);
  } finally { globalThis.fetch = real; }
  const dialog = await readFile(new URL('../../src/components/meals/ImproveMealsDialog.js', import.meta.url), 'utf8');
  assert.ok(dialog.includes('Le texte de tes repas perso sera copié dans le prompt : relis-le avant de le coller dans une IA.'));
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon/.test(dialog));
});
