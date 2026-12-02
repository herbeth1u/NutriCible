// tests/ai/patch.test.mjs : application d'une réponse au recueil entier (lot D) : sigOf, applyPatches, undoPatches ; garde-fous et cas 56 à 59 et 63 de la section 8 des specs.
// Fonctions pures : repas perso fictifs de tests/ai/perso.mjs ; les invariants D1 à D7 sont dans patch-invariants.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { STATUS } from '../../src/ai/format.js';
import { parseReply } from '../../src/ai/reply.js';
import { applyPatches, sigOf, undoPatches } from '../../src/ai/patch.js';
import { OFFAL, baseNames, better, cfg, ctxOf, frozen, itemsOf, persoMeals, plan, sigsOf } from './perso.mjs';

test('sigOf : [name, prep, notes, tags] ; une clé absente vaut une chaîne vide, l\'ordre des tags compte', () => {
  const m = { name: 'A', prep: 'B', notes: 'C', tags: ['Chaud', 'Froid'] };
  assert.equal(sigOf(m), '["A","B","C",["Chaud","Froid"]]');
  assert.equal(sigOf({ name: 'A' }), '["A","","",[]]');
  assert.notEqual(sigOf(m), sigOf({ ...m, tags: ['Froid', 'Chaud'] }));
  assert.equal(sigOf({ ...m, time: 5, items: [['x', 1]] }), sigOf(m), 'seuls ces quatre champs comptent');
});

test('applyPatches : ne change que les clés du patch des repas cochés, sans rien muter ; les autres gardent leur référence', () => {
  const meals = persoMeals(4);
  const before = frozen(meals);
  const items = itemsOf(meals);
  const patches = plan(items, [['v1', better('Nouveau nom', { preparation: 'Cuire 10 min.' })], ['v2', better('Autre nom')], ['v3', { statut: STATUS.OK }]]);
  const r = applyPatches(meals, patches, ['perso-0'], sigsOf(meals), ctxOf(baseNames));
  assert.deepEqual(r.applied, ['perso-0']);
  assert.deepEqual(r.stale, []);
  assert.deepEqual(frozen(meals), before, 'entrée non mutée');
  assert.equal(r.meals[0].name, 'Nouveau nom');
  assert.equal(r.meals[0].prep, 'Cuire 10 min.');
  assert.equal(r.meals[0].notes, 'Note 0', 'clé absente du patch : inchangée');
  assert.deepEqual(r.meals.slice(1).map((m, i) => m === meals[i + 1]), [true, true, true], 'v2 non cochée, v3 ok, v4 non mentionnée : même référence');
  assert.equal(r.before.get('perso-0'), meals[0]);
  assert.deepEqual([...r.before.keys()], ['perso-0']);
});

test('garde-fou 3 (cas 58) : un repas dont l\'empreinte a changé, ou supprimé, est ignoré et compté ; sans empreinte, rien n\'est écrasé', () => {
  const meals = persoMeals(3);
  const sigs = sigsOf(meals);
  const patches = plan(itemsOf(meals), [['v1', better('N1')], ['v2', better('N2')], ['v3', better('N3')]]);
  const now = [{ ...meals[0], notes: 'retouchée à la main' }, meals[1]]; // v1 modifié, v3 supprimé
  const r = applyPatches(now, patches, ['perso-0', 'perso-1', 'perso-2'], sigs, ctxOf());
  assert.deepEqual(r.applied, ['perso-1']);
  assert.deepEqual(r.stale.sort(), ['perso-0', 'perso-2']);
  assert.equal(r.meals[0], now[0], 'le repas modifié n\'est pas touché');
  assert.deepEqual(applyPatches(meals, patches, ['perso-0'], undefined, ctxOf()).applied, [], 'sans empreintes : tout est ignoré');
  assert.deepEqual(applyPatches(meals, patches, ['perso-0'], new Map(), ctxOf()).stale, ['perso-0']);
});

test('cas 56 : un champ identique à l\'actuel (casse, espaces, accents) est écarté ; plus aucun champ : pas de patch, repas absent de l\'aperçu', () => {
  const meals = persoMeals(2);
  const items = itemsOf(meals);
  const p = plan(items, [['v1', better('  PERSO 0 ' + meals[0].name.slice('Perso 0 '.length).toUpperCase(), { preparation: meals[0].prep.toUpperCase(), note: 'Nouvelle note' })], ['v2', better(meals[1].name.toUpperCase(), { preparation: `  ${meals[1].prep}  `, note: meals[1].notes })]]);
  assert.equal(p.length, 1);
  assert.deepEqual(Object.keys(p[0].patch).sort(), ['notes', 'touchesOffal']);
});

test('cas 57 : tags (hors liste conservés, set / add / remove, abats signalé) ; liste identique : aucun changement', () => {
  const meals = persoMeals(3, (i) => (i === 0 ? ['Chaud', 'Maison', OFFAL] : i === 1 ? ['Froid'] : []));
  const items = itemsOf(meals);
  const p = plan(items, [['v1', better(undefined, { tags: ['Froid'] })], ['v2', better(undefined, { tags: ['Froid'] })], ['v3', better(undefined, { tags: [OFFAL, 'Chaud'] })]]);
  assert.deepEqual(p.map((x) => x.id), ['v1', 'v3'], 'v2 : liste identique, aucun patch');
  const [a, c] = p;
  assert.deepEqual(a.patch.tags, { set: ['Maison', 'Froid'], add: ['Froid'], remove: ['Chaud', OFFAL] }, 'le tag hors liste « Maison » est conservé');
  assert.equal(a.patch.touchesOffal, true, 'retrait du tag d\'abats signalé');
  assert.equal(c.patch.touchesOffal, true, 'ajout du tag d\'abats signalé');
  const r = applyPatches(meals, p, ['perso-0', 'perso-2'], sigsOf(meals), ctxOf());
  assert.deepEqual(r.meals[0].tags, ['Maison', 'Froid']);
  assert.ok(r.meals[2].tags.includes(OFFAL) && r.meals[2].tags.includes('Chaud'));
  const parsed = parseReply('NUTRICIBLE REPAS v1\n[v1]\nstatut: ameliorer\ntags: Chaud, Épicé\nFIN', items.slice(0, 1), cfg);
  assert.equal(parsed.ok, true);
  assert.ok(parsed.warnings.some((w) => /hors liste/.test(w)));
  assert.equal(plan(items.slice(0, 1), [...parsed.replies]).length, 0, 'tag hors liste : clé tags ignorée, repas inchangé');
});

test('un patch tags sans `set` s\'applique par add et remove', () => {
  const meals = persoMeals(1, () => ['Chaud', 'Froid']);
  const r = applyPatches(meals, [{ id: 'v1', ref: 'perso-0', patch: { tags: { add: ['Blender'], remove: ['Chaud'] }, touchesOffal: false } }], ['perso-0'], sigsOf(meals), ctxOf());
  assert.deepEqual(r.meals[0].tags, ['Froid', 'Blender']);
});

test('cas 59 : nom déjà pris par un repas du recueil, un autre repas perso ou proposé deux fois ; le premier de l\'ordre d\'envoi garde le nom exact', () => {
  const meals = persoMeals(4);
  const items = itemsOf(meals);
  const taken = baseNames[0];
  const patches = plan(items, [['v1', better(taken)], ['v2', better(meals[3].name)], ['v3', better('Soupe maison')], ['v4', better('Soupe maison')]]);
  const r = applyPatches(meals, patches, meals.map((m) => m.id), sigsOf(meals), ctxOf(baseNames));
  assert.deepEqual(r.meals.map((m) => m.name), [`${taken} 2`, `${meals[3].name} 2`, 'Soupe maison', 'Soupe maison 2']);
  const off = applyPatches(meals, patches, ['perso-3'], sigsOf(meals), ctxOf(baseNames));
  assert.equal(off.meals[3].name, 'Soupe maison', 'seuls les repas cochés comptent : le v3 non coché ne prend pas le nom');
  // le nom actuel du repas lui-même n'est pas « pris » : renommer en ajoutant seulement une casse différente est écarté en amont, mais un suffixe numéroté actuel peut se retrouver
  const self = [{ ...meals[0], name: 'Soupe 2' }, { ...meals[1], name: 'Soupe' }];
  const q = applyPatches(self, [{ id: 'v1', ref: 'perso-0', patch: { name: 'Soupe', touchesOffal: false } }], ['perso-0'], sigsOf(self), ctxOf());
  assert.deepEqual([q.meals[0].name, q.applied], ['Soupe 2', []], '« Soupe » est pris par l\'autre repas ; « Soupe 2 » est son propre nom (pas « pris ») : le suffixe redonne le nom actuel, rien de réel ne change');
});

test('cas 63 et D6 : annuler restitue exactement la version d\'avant ; un repas modifié ou supprimé depuis est ignoré et compté', () => {
  const meals = persoMeals(5, (i) => (i === 0 ? [OFFAL] : []));
  const patches = plan(itemsOf(meals), meals.map((m, i) => [`v${i + 1}`, better(`Meilleur ${i}`, { preparation: `Étapes ${i}.`, tags: i === 0 ? ['Chaud'] : ['Froid'] })]));
  const orig = frozen(meals);
  const r = applyPatches(meals, patches, meals.map((m) => m.id), sigsOf(meals), ctxOf(baseNames));
  const after = new Map(r.applied.map((id) => [id, sigOf(r.meals.find((m) => m.id === id))]));
  const u = undoPatches(r.meals, r.before, after);
  assert.deepEqual(frozen(u.meals), orig);
  assert.deepEqual([u.restored.length, u.skipped.length], [5, 0]);
  const now = [{ ...r.meals[0], prep: 'retouché' }, r.meals[1], r.meals[2], r.meals[3]]; // 0 modifié, 4 supprimé
  const v = undoPatches(now, r.before, after);
  assert.deepEqual(v.skipped.sort(), ['perso-0', 'perso-4']);
  assert.equal(v.restored.length, 3);
  assert.equal(v.meals[0], now[0], 'le repas modifié depuis garde sa version');
  assert.deepEqual(frozen(v.meals.slice(1)), orig.slice(1, 4));
});
