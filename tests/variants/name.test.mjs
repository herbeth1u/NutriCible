// tests/variants/name.test.mjs : nom d'une variante (variantName, 5.1 des specs) : table 4.4 (12 cas isolés, 2 chaînes), cas limites 16 à 18, 25 à 27, propriétés sur le recueil.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32 } from '../../src/planner.js';
import { canon, fold, formes, trouver, variantName } from '../../src/variants/name.js';
import { world } from '../helpers.mjs';

const setup = async () => {
  const w = await world();
  const opts = { qualifiers: w.config.variants.qualifiers, nameMax: w.config.variants.nameMax };
  const F = (id) => w.foodIdx.get(id);
  const nameOf = (n, a, b, o = opts) => variantName(n, F(a), F(b), o);
  return { w, opts, F, nameOf };
};

// Table 4.4 des specs : nom d'origine, ancien → nouveau, règle, nom attendu.
const TABLE = [
  ['Porridge copieux banane chia et noix', 'banane', 'pomme', 1, 'Porridge copieux pomme chia et noix'],
  ['Bol fromage blanc muesli chocolat et banane', 'muesli-chocolat', 'muesli-fruits-rouges', 1, 'Bol fromage blanc muesli fruits rouges et banane'],
  ['Porridge compote tiède de fruits rouges et fromage blanc', 'fruits-rouges-surgeles', 'ananas', 1, "Porridge compote tiède d'ananas et fromage blanc"],
  ['Grande salade de riz poulet haricots rouges et avocat', 'riz-complet', 'pommes-de-terre', 1, 'Grande salade de pommes de terre poulet haricots rouges et avocat'],
  ['Salade de semoule œufs durs et courgette (avant une grosse sortie)', 'oeufs', 'houmous', 1, 'Salade de semoule houmous et courgette (avant une grosse sortie)'],
  ['Salade de riz complet crevettes et pamplemousse', 'pamplemousse', 'kiwi', 1, 'Salade de riz complet crevettes et kiwi'],
  ['Clafoutis mixé aux quetsches', 'quetsches', 'mirabelles', 2, 'Clafoutis mixé aux quetsches (mirabelles à la place de quetsches)'],
  ['Riz au lait banane et miel', 'lait-demi-ecreme', 'lait-ecreme', 2, 'Riz au lait banane et miel (lait écrémé à la place de lait)'],
  ['Overnight oats mangue-ananas', 'lait-ecreme', 'lait-demi-ecreme', 3, 'Overnight oats mangue-ananas avec lait demi-écrémé'],
  ['Porridge chocolat et banane', 'cacao-non-sucre', 'cacao-sucre', 3, 'Porridge chocolat et banane avec cacao sucré'],
  ['Salade de semoule œufs durs et courgette (avant une grosse sortie)', 'courgette', 'concombre', 1, 'Salade de semoule œufs durs et concombre (avant une grosse sortie)'],
  ['Porridge léger lait et miel', 'banane', 'poire', 3, 'Porridge léger lait et miel avec poire'],
];

test('noms : les 12 cas isolés de 4.4 (nom et règle)', async () => {
  const { nameOf } = await setup();
  for (const [nom, a, b, rule, expected] of TABLE) assert.deepEqual(nameOf(nom, a, b), { name: expected, rule, fallback: false }, `${a} → ${b}`);
});

test('noms : les 2 substitutions en chaîne de 4.4 (le nom produit est réinjecté)', async () => {
  const { nameOf } = await setup();
  const one = nameOf('Porridge léger lait et miel', 'lait-demi-ecreme', 'lait-ecreme').name;
  assert.equal(one, 'Porridge léger lait écrémé et miel');
  assert.equal(nameOf(one, 'lait-ecreme', 'lait-poudre-ecreme').name, 'Porridge léger lait en poudre et miel');
  const avec = nameOf('Salade riz poulet', 'crevettes', 'saumon').name;
  assert.equal(avec, 'Salade riz poulet avec saumon');
  assert.equal(nameOf(avec, 'riz-complet', 'pates-completes').name, 'Salade pâtes complètes poulet avec saumon');
  // règle 3 : « et » remplace « avec » quand le nom en contient déjà un
  assert.equal(nameOf(avec, 'courgette', 'concombre').name, 'Salade riz poulet avec saumon et concombre');
});

test('noms : majuscule en tête de nom, nom propre conservé, « d\' » devant une voyelle et « de » devant une consonne (règle 1)', async () => {
  const { nameOf } = await setup();
  assert.equal(nameOf('Banane et noix au miel', 'banane', 'pomme').name, 'Pomme et noix au miel');
  assert.equal(nameOf('Pain et noix', 'noix', 'saint-nectaire').name, 'Pain et Saint-Nectaire');
  assert.equal(nameOf('Pain et noix', 'pain-complet-maison', 'saint-nectaire').name, 'Saint-Nectaire et noix');
  assert.equal(nameOf('Compote de pommes tiède', 'compote-maison-pommes', 'ananas').name, "Ananas tiède");
  assert.equal(nameOf("Gâteau d'ananas", 'ananas', 'banane').name, 'Gâteau de banane');
  assert.equal(nameOf('Gâteau de banane', 'banane', 'ananas').name, "Gâteau d'ananas");
  assert.equal(nameOf('Gâteau de banane', 'banane', 'kiwi').name, 'Gâteau de kiwi');
});

test('noms : articles bloquants (règle 2) et mot trouvé dans un mot plus long (cas 27)', async () => {
  const { nameOf } = await setup();
  for (const art of ['au', 'aux', 'du', 'des', 'le', 'la', 'les', 'un', 'une', "l'", 'de la', "de l'", 'à la', "à l'"]) {
    const sep = art.endsWith("'") ? '' : ' ';
    const r = nameOf(`Gratin ${art}${sep}banane`, 'banane', 'kiwi');
    assert.equal(r.rule, 2, art);
    assert.equal(r.name, `Gratin ${art}${sep}banane (kiwi à la place de banane)`, art);
  }
  assert.equal(nameOf('Gratin AU Banane', 'banane', 'kiwi').rule, 2, 'insensible à la casse');
  // « mangue » ne se trouve pas dans « mangue-ananas » (le tiret fait partie d'un mot)
  assert.deepEqual(nameOf('Overnight oats mangue-ananas', 'mangue', 'kiwi'), { name: 'Overnight oats mangue-ananas avec kiwi', rule: 3, fallback: false });
  assert.equal(nameOf('Overnight oats mangue-ananas', 'melange-mangue-ananas-surgele', 'kiwi').name, 'Overnight oats kiwi');
});

test('noms : cas 16 et 17, suffixes « (copie) » et « (variante) » retirés, suffixe entre parenthèses conservé', async () => {
  const { nameOf } = await setup();
  assert.equal(nameOf('Porridge chocolat et banane (copie)', 'banane', 'pomme').name, 'Porridge chocolat et pomme');
  assert.equal(nameOf('Porridge chocolat et banane (variante) 2', 'banane', 'pomme').name, 'Porridge chocolat et pomme');
  assert.equal(nameOf('Porridge chocolat et banane (copie)', 'noix', 'amandes').name, 'Porridge chocolat et banane avec amandes');
  assert.equal(nameOf('Salade de pâtes (avant une grosse sortie)', 'noix', 'amandes').name, 'Salade de pâtes avec amandes (avant une grosse sortie)');
  assert.equal(nameOf('Salade de pâtes (copie) (avant une grosse sortie)', 'noix', 'amandes').name, 'Salade de pâtes (copie) avec amandes (avant une grosse sortie)');
});

test('noms : cas 18, nom trop long → « nom (variante) » tronqué à la limite de mot et dans nameMax', async () => {
  const { opts, nameOf, F } = await setup();
  const long = 'Grande salade composée de riz complet avec crevettes et haricots rouges pour un déjeuner copieux';
  const r = nameOf(long, 'riz-complet', 'pates-completes', { ...opts, nameMax: 60 });
  assert.equal(r.fallback, true);
  assert.ok(r.name.length <= 60, r.name);
  assert.ok(r.name.endsWith(' (variante)'), r.name);
  assert.equal(r.name, 'Grande salade composée de riz complet avec (variante)');
  const wordy = { id: 'perso-y', name: 'Mélange', court: 'mélange de céréales complètes avec graines et fruits secs' };
  const fits = variantName(long, F('riz-complet'), wordy, opts); // le nom calculé dépasse nameMax, le nom d'origine + « (variante) » tient
  assert.equal(fits.fallback, true);
  assert.equal(fits.name, `${long} (variante)`);
  assert.equal(nameOf('Porridge chocolat et banane', 'banane', 'pomme', { ...opts, nameMax: 40 }).fallback, false);
});

test('noms : cas 25, aliment sans court → son nom complet ; formes, canon et trouver', async () => {
  const { w, opts, F } = await setup();
  const sansCourt = { id: 'perso-x', name: 'Granola maison', per100: F('banane').per100 };
  assert.deepEqual(formes(sansCourt), ['Granola maison']);
  assert.equal(canon(sansCourt), 'Granola maison');
  assert.equal(variantName('Bol de fromage blanc', F('banane'), sansCourt, opts).name, 'Bol de fromage blanc avec Granola maison');
  assert.equal(variantName('Granola maison et lait', sansCourt, F('banane'), opts).name, 'Banane et lait');
  assert.deepEqual(formes(F('flocons-avoine')), ["flocons d'avoine", 'avoine', 'flocons']);
  assert.deepEqual(trouver('Porridge aux flocons d\'avoine', F('flocons-avoine')), { index: 13, len: 16 }); // la plus longue à position égale
  assert.deepEqual(trouver('Bol de flocons', F('flocons-avoine')), { index: 7, len: 7 });
  assert.equal(trouver('Salade de riz', F('pommes-de-terre')), null);
  assert.deepEqual(trouver('Salade de pommes de terre', F('pommes-de-terre')), { index: 10, len: 15 });
  assert.deepEqual(trouver('Crevettes sautées', F('crevettes')), { index: 0, len: 9 }); // s final toléré
  assert.ok(w.foodIdx.size === 102);
});

test('noms : fold conserve les positions (même longueur) et ne garde que du minuscule sans accent', () => {
  for (const s of ['Œufs durs', 'Crème brûlée à l’ananas', 'ÉCRASÉE', 'Æther', 'Saint-Nectaire', 'áppel', '']) {
    assert.equal(fold(s).length, s.normalize('NFC').length, s);
  }
  assert.equal(fold('Œufs à l’ananas'), "oufs a l'ananas");
  assert.equal(fold('Crème brûlée'), 'creme brulee');
});

test('noms : propriétés sur le recueil (repas × ligne × nouvel aliment, 500 tirages)', async () => {
  const { w, opts, F } = await setup();
  const foods = [...w.foodIdx.values()];
  const pairs = w.meals.flatMap((m) => m.lines.filter((l) => l.kind === 'food' && l.food).map((l) => [m, l]));
  assert.ok(pairs.length > 800, 'plus de 800 paires repas × ligne');
  const rnd = mulberry32(2024);
  for (let i = 0; i < 500; i += 1) {
    const [m, l] = pairs[Math.floor(rnd() * pairs.length)];
    const nf = foods[Math.floor(rnd() * foods.length)];
    if (nf.id === l.food.id) continue;
    const a = variantName(m.name, l.food, nf, opts);
    const b = variantName(m.name, l.food, nf, opts);
    assert.deepEqual(a, b, 'déterministe');
    assert.ok(a.name.length > 0 && a.name.length <= opts.nameMax, a.name);
    assert.ok([1, 2, 3].includes(a.rule));
    if (!a.fallback) assert.ok(fold(a.name).includes(fold(canon(nf))), `${a.name} doit contenir ${canon(nf)}`);
    assert.ok(!a.name.endsWith('(variante)') || a.fallback, `(variante) seulement en repli : ${a.name}`);
  }
  assert.equal(F('riz-complet').court, 'riz complet|riz');
});
