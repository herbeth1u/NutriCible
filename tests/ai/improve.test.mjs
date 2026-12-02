// tests/ai/improve.test.mjs : « Améliorer mes repas avec une IA » côté magasin (lot D) : repas envoyés, application en une écriture, annulation, protections ; cas 51, 52, 58, 63 et 64 de la section 8, D5.
// Outils communs : tests/ai/improve-boot.mjs (store sur stockage factice, profil FICTIF).
import test from 'node:test';
import assert from 'node:assert/strict';
import { watch } from '../../src/vue.js';
import { addPerso, analyze, block, boot, copy, json, memory, reply } from './improve-boot.mjs';

test('cas 51 : aucun repas perso : rien à envoyer, rien à analyser ; cas 52 : repas à aliment supprimé ou sans ingrédient non envoyé, listé avec sa raison, jamais modifié', async () => {
  const S = await boot();
  assert.deepEqual(S.improveItems(), { items: [], skipped: [] });
  const [ok, gone, empty] = addPerso(S, 3);
  S.state.user.meals.find((m) => m.id === gone).items[0][0] = 'aliment-inexistant';
  S.state.user.meals.find((m) => m.id === empty).items = [];
  const { items, skipped } = S.improveItems();
  assert.deepEqual(items.map((it) => it.ref), [ok]);
  assert.deepEqual(skipped.map((s) => [s.id, s.reason]).sort(), [[empty, 'aucun ingrédient'], [gone, 'aliment supprimé']].sort());
  const before = copy(S);
  const r = analyze(S, reply(block('v1', { nom: 'Mieux' }), block('v2', { nom: 'Ignoré' })));
  assert.equal(r.r.ok, true);
  S.applyImprove(r.items.map((it) => it.ref).concat([gone, empty]));
  const after = copy(S);
  assert.equal(json(after.find((m) => m.id === gone)), json(before.find((m) => m.id === gone)));
  assert.equal(json(after.find((m) => m.id === empty)), json(before.find((m) => m.id === empty)));
  assert.equal(after.find((m) => m.id === ok).name, 'Mieux');
});

test('repas envoyés : tous les repas perso (base exclue), facultatifs, triés par catégorie de la config puis par nom, identifiants v1 à vN, tags manuels ; un seul prompt', async () => {
  const S = await boot();
  addPerso(S, 12);
  const { items } = S.improveItems();
  assert.equal(items.length, 12);
  assert.ok(items.every((it, i) => it.id === `v${i + 1}` && it.mandatory === false && !it.change && it.lines.length > 0));
  const cats = S.config.value.categories;
  const key = (it) => [cats.indexOf(it.category), it.name];
  const sorted = [...items].sort((a, b) => key(a)[0] - key(b)[0] || key(a)[1].localeCompare(key(b)[1]));
  assert.deepEqual(items.map((i) => i.ref), sorted.map((i) => i.ref));
  const p = S.aiPrompt(items);
  assert.match(p, /Je te donne 12 repas/);
  assert.equal((p.match(/^\[v\d+\]$/gm) ?? []).length, 12 + 4, 'blocs + les quatre identifiants de l\'exemple de réponse');
  assert.ok(!p.includes('consigne') && !p.includes('changement :'));
  for (const t of S.config.value.manualTags) assert.ok(p.includes(`- ${t}`), `tag ${t} dans le prompt`);
  assert.ok(!/weightKg|heightCm|budget|calories actives|métabolisme/i.test(p), 'aucune donnée de profil ni de budget');
  assert.ok(S.state.user.meals.every((m) => !p.includes(m.id)), 'identifiants internes jamais envoyés');
});

test('applyImprove : une seule écriture de state.user.meals ; seuls name, prep, notes et tags des repas cochés changent ; toast ; bandeau « Annuler » : undoImprove restitue exactement', async () => {
  const S = await boot();
  const ids = addPerso(S, 6);
  const before = copy(S);
  const { items, pv } = analyze(S, reply(block('v1', { nom: 'Nom un', prep: 'Cuire 5 min.' }), block('v2', { note: 'Astuce.', tags: 'Froid' }), block('v3', { nom: 'Nom trois' }), '[v4]\nstatut: ok'));
  assert.equal(pv.cards.length, 3);
  let writes = 0;
  const stop = watch(() => S.state.user.meals, () => { writes += 1; }, { deep: true, flush: 'sync' });
  const checked = [items[0].ref, items[1].ref]; // v3 décoché
  const r = S.applyImprove(checked);
  stop();
  assert.deepEqual(r, { applied: 2, stale: 0 });
  assert.equal(writes, 1, 'une seule écriture');
  assert.equal(S.state.ui.toast, '2 repas améliorés');
  const after = copy(S);
  assert.equal(after.length, before.length);
  for (const [i, m] of after.entries()) {
    const old = before[i];
    const rest = (x) => json({ ...x, name: 0, prep: 0, notes: 0, tags: 0 });
    assert.equal(rest(m), rest(old), 'seuls name, prep, notes et tags peuvent changer');
    assert.equal(json(m) === json(old), !checked.includes(m.id), `${m.id} : changé seulement s'il est coché`);
  }
  assert.equal(S.improveUndo.value, 2);
  const undo = S.undoImprove();
  assert.deepEqual(undo, { restored: 2, skipped: 0 });
  assert.equal(json(S.state.user.meals), json(before), 'restitution exacte');
  assert.equal(S.improveUndo.value, 0);
  assert.equal(S.state.ui.toast, '2 repas restaurés');
  assert.ok(ids.length === 6);
});

test('cas 58 : repas modifié entre la copie du prompt et « Appliquer » : ignoré, compté, jamais écrasé', async () => {
  const S = await boot();
  addPerso(S, 3);
  const { items } = S.improveItems();
  const sent = JSON.parse(json(items)); // prompt copié ici : empreintes relevées
  const text = reply(block('v1', { nom: 'Un' }), block('v2', { nom: 'Deux' }), block('v3', { nom: 'Trois' }));
  S.improveReply(sent, text, items);
  const meal = S.state.user.meals.find((m) => m.id === items[1].ref);
  S.saveMeal({ ...JSON.parse(json(meal)), notes: 'Retouchée à la main' }); // entre la copie et l'application
  const pv = S.improvePreview(items.map((it) => it.ref));
  assert.equal(pv.cards.find((c) => c.ref === items[1].ref).stale, true);
  assert.equal(pv.staleChecked, 1);
  const r = S.applyImprove(items.map((it) => it.ref));
  assert.deepEqual(r, { applied: 2, stale: 1 });
  assert.equal(S.state.ui.toast, '2 repas améliorés, 1 modifié entre-temps, ignoré');
  assert.equal(S.state.user.meals.find((m) => m.id === items[1].ref).notes, 'Retouchée à la main');
  assert.equal(S.state.user.meals.find((m) => m.id === items[1].ref).name, items[1].name, 'nom non écrasé');
});

test('cas 63 et 64 : une écriture venue d\'ailleurs (enregistrer, supprimer) efface l\'annulation ; rien de l\'annulation n\'est stocké ni sauvegardé', async () => {
  const S = await boot();
  addPerso(S, 3);
  for (const other of [(id) => S.saveMeal({ ...JSON.parse(json(S.state.user.meals.find((m) => m.id === id))), prep: 'autre' }), (id) => S.deleteMeal(id)]) {
    const { items } = analyze(S, reply(block('v1', { nom: `Nom ${Math.random()}` }), block('v2', { nom: `Nom ${Math.random()}` })));
    assert.equal(S.applyImprove(items.map((it) => it.ref)).applied >= 1, true);
    assert.ok(S.improveUndo.value >= 1);
    const keys = [...memory.keys()].join();
    assert.ok(!/undo|annul|improve/i.test(keys.replace(/planUndo/g, '')), `aucune clé d'annulation stockée : ${keys}`);
    other(items[0].ref);
    assert.equal(S.improveUndo.value, 0, 'bandeau disparu');
    assert.deepEqual(S.undoImprove(), { restored: 0, skipped: 0 });
    addPerso(S, 1, { prefix: `Autre${memory.size}` });
  }
  const { items } = analyze(S, reply(block('v1', { nom: 'Fermé' })));
  S.applyImprove([items[0].ref]);
  S.dismissImproveUndo(); // « ✕ »
  assert.equal(S.improveUndo.value, 0);
  assert.equal(S.state.user.meals.some((m) => m.name === 'Fermé'), true, 'fermer le bandeau garde les repas améliorés');
  const again = analyze(S, reply(block('v1', { nom: 'Deux fois 1' }), block('v2', { nom: 'Deux fois 2' })));
  S.applyImprove(again.items.map((it) => it.ref));
  const second = analyze(S, reply(block('v1', { nom: 'Troisième' })));
  S.applyImprove([second.items[0].ref]);
  assert.equal(S.improveUndo.value, 1, 'une nouvelle amélioration remplace l\'annulation précédente');
});

test('D5 dans le magasin : un nom pris par le recueil ou par un autre repas reçoit un suffixe ; l\'aperçu affiche le nom qui sera écrit', async () => {
  const S = await boot();
  addPerso(S, 3);
  const baseName = S.state.base.meals[0].name;
  const { items, pv } = analyze(S, reply(block('v1', { nom: baseName }), block('v2', { nom: 'Pareil' }), block('v3', { nom: 'Pareil' })));
  const after = (c) => c.rows.find((r) => r.key === 'name').after;
  assert.deepEqual(pv.cards.map(after), [`${baseName} 2`, 'Pareil', 'Pareil 2']);
  const off = S.improvePreview([items[2].ref]); // seul v3 coché : il garde le nom exact
  assert.equal(after(off.cards[2]), 'Pareil');
  S.applyImprove(items.map((it) => it.ref));
  const names = S.meals.value.map((m) => m.name.toLowerCase());
  assert.equal(new Set(names).size, names.length, 'aucun doublon dans le recueil entier');
});

test('repas voisins : un nom pollué (« (variante) », « (variante) 2 ») reçoit les repas de même nom de base, recueil et perso, avec leurs ingrédients ; un nom propre n\'en reçoit pas', async () => {
  const S = await boot();
  const [a, b, c] = addPerso(S, 3);
  const origin = S.meals.value.find((m) => m.origin === 'recueil');
  const set = (id, name) => { S.state.user.meals.find((m) => m.id === id).name = name; };
  set(a, `${origin.name} (variante)`);
  set(b, `${origin.name} (variante) 2`);
  const { items } = S.improveItems();
  const by = (n) => items.find((it) => it.name === n);
  assert.deepEqual(by(`${origin.name} (variante)`).near.map((n) => n.name).sort(), [origin.name, `${origin.name} (variante) 2`].sort());
  assert.ok(by(`${origin.name} (variante)`).near.every((n) => n.lines.length > 0));
  assert.equal(items.find((it) => it.ref === c).near, undefined);
});
