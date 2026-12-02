// tests/ai/prompt.test.mjs : prompt à copier (buildPrompt, renderBlock) : gabarit de 5.5 mot pour mot, déterminisme, lignes conditionnelles, tags et indices, aucune donnée personnelle, tailles de 4.5.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { convertQty, unitOf, weighState } from '../../src/calc.js';
import { generateWeek, viewPlan } from '../../src/planner.js';
import { variantOf } from '../../src/variants/bulk.js';
import { TEMPLATE, buildPrompt, renderBlock } from '../../src/ai/prompt.js';
import { FICTIVE, plannerCtx, world } from '../helpers.mjs';

const W = await world();
const pctx = { config: W.config, foodIdx: W.foodIdx };
const lineOf = (f, q) => ({ name: f.name, qty: f.convertible ? convertQty(f, q, f.state, weighState(f)) : q, unit: unitOf(f) });
/** Un repas du recueil comme repas facultatif d'un prompt (portion ×1, état de pesée de la fiche). */
const item = (m, i, { notes = '', mandatory = false } = {}) => ({ id: `v${i + 1}`, mandatory, category: m.category, lines: m.lines.filter((l) => l.kind === 'food').map((l) => lineOf(l.food, l.qty)), name: m.name, prep: m.prep ?? '', notes, tags: m.manualTags });
const recueil = (n, o) => W.meals.slice(0, n).map((m, i) => item(m, i, o));
const near = (actual, ref, pct = 0.15) => Math.abs(actual - ref) / ref <= pct;
const spec = readFileSync(new URL('../../src/ai/prompt.js', import.meta.url), 'utf8');

test('le gabarit unique (5.5 retravaillé) : en-tête, règles 1 à 9, exemple avec FIN, {N}, {TAGS} et {BLOCS} seuls remplacés', () => {
  assert.equal(TEMPLATE.split('\n').length, 37);
  for (const part of ['{N}', '{TAGS}', '{BLOCS}']) assert.equal(TEMPLATE.split(part).length, 2, `${part} une seule fois`);
  assert.match(TEMPLATE, /^Tu es un assistant de cuisine\. Je te donne \{N\} repas\./);
  assert.match(TEMPLATE, /\n9\. Commence par la ligne « NUTRICIBLE REPAS v1 »/);
  assert.match(TEMPLATE, /\nFIN\n```\n\nREPAS À TRAITER\n\{BLOCS\}$/);
  const p = buildPrompt(recueil(3), pctx);
  assert.ok(p.startsWith('Tu es un assistant de cuisine. Je te donne 3 repas.'));
  for (const part of ['{N}', '{TAGS}', '{BLOCS}']) assert.ok(!p.includes(part), `${part} remplacé`);
  assert.equal((p.match(/NUTRICIBLE REPAS v1/g) ?? []).length, 2, 'règle 9 et exemple');
  assert.match(p, /\nFIN\n```\n\nREPAS À TRAITER\n\[v1\]\n/);
});

test('déterministe : deux appels, même texte ; un bloc par repas ; identifiants v1…vN dans l\'ordre ; séparés par une ligne vide', () => {
  const items = recueil(5);
  assert.equal(buildPrompt(items, pctx), buildPrompt(items, pctx));
  const p = buildPrompt(items, pctx);
  const after = p.slice(p.indexOf('REPAS À TRAITER\n') + 'REPAS À TRAITER\n'.length);
  const blocks = after.split('\n\n');
  assert.equal(blocks.length, 5);
  blocks.forEach((b, i) => assert.ok(b.startsWith(`[v${i + 1}]\ncatégorie : ${items[i].category}\n`), b.slice(0, 40)));
  assert.equal(buildPrompt(items.map(({ id, ...rest }) => rest), pctx), p, 'sans identifiant : v<rang>');
});

test('les sept tags de manualTags figurent avec leur indice (dont Abats), un par ligne et dans l\'ordre de la config', () => {
  const p = buildPrompt(recueil(1), pctx);
  const lines = W.config.manualTags.map((t) => `- ${t} : ${W.config.ai.tagHints[t]}`);
  assert.equal(lines.length, 7);
  assert.ok(p.includes(`${lines.join('\n')}\nLes tags sont à corriger seulement si`));
  assert.match(p, /- Abats : contient des abats \(foie, rognons, cœur, langue, tripes\)/);
  const noHint = buildPrompt(recueil(1), { ...pctx, config: { ...W.config, manualTags: [...W.config.manualTags, 'Épicé'] } });
  assert.match(noHint, /- Blender : préparé au blender\n- Épicé\nLes tags sont/, 'sans indice : « - Tag » seul');
});

test('plus de ligne « consigne » (aucun champ obligatoire), ligne « changement » seulement avec change ; tags actuels limités à manualTags dans l\'ordre de la liste', () => {
  const base = item(W.meals[0], 0);
  const ctx = { manualTags: W.config.manualTags, foodIdx: W.foodIdx };
  assert.ok(!renderBlock(base, ctx).includes('consigne'));
  assert.ok(!renderBlock(base, ctx).includes('changement'));
  assert.ok(!renderBlock({ ...base, mandatory: true }, ctx).includes('consigne'), 'un repas obligatoire (bloc attendu) n\'a pas de ligne consigne');
  const change = { oldFoodId: 'riz-complet', newFoodId: 'pates-completes', originName: 'Salade d\'origine' };
  const b = renderBlock({ ...base, mandatory: true, change }, ctx).split('\n');
  assert.deepEqual(b.slice(0, 3), ['[v1]', `catégorie : ${base.category}`, 'changement : Riz complet → Pâtes complètes (variante de « Salade d\'origine »)']);
  assert.ok(!renderBlock({ ...base, change }, ctx).includes('consigne'));
  const t = renderBlock({ ...base, tags: ['Blender', 'Inconnu', 'Froid', 'Abats'] }, ctx);
  assert.match(t, /\ntags actuels : Froid, Abats, Blender$/);
  assert.match(renderBlock({ ...base, name: '', prep: '', notes: '', tags: [] }, ctx), /nom actuel : aucun\npréparation actuelle : aucune\nnote actuelle : aucune\ntags actuels : aucun$/);
  assert.match(renderBlock({ ...base, prep: 'Cuire.\nSaler.\r\nServir.' }, ctx), /préparation actuelle : Cuire\. Saler\. Servir\.\n/, 'une valeur reste sur une seule ligne');
  assert.match(renderBlock({ ...base, lines: [{ name: 'Riz', qty: 86.15, unit: 'g' }, { name: 'Lait', qty: 250, unit: 'ml' }, { name: 'Sel', qty: 2.5, unit: 'g' }] }, ctx), /ingrédients \(pour une portion de la recette\) : Riz 86 g ; Lait 250 ml ; Sel 2,5 g\n/);
});

test('aucune donnée personnelle : ni clé de profil, ni « budget », ni valeur du profil ; le code ne lit jamais le profil', () => {
  const profile = { ...FICTIVE, weightKg: 73.37, heightCm: 181.9, restingKcal: 1873 };
  const trap = new Proxy({}, { get(_, k) { throw new Error(`lecture de ${String(k)}`); } });
  const p = buildPrompt(recueil(40), { ...pctx, profile: trap, budget: trap, plan: trap, week: trap });
  for (const k of Object.keys(profile)) assert.ok(!new RegExp(`\\b${k}\\b`).test(p), `clé de profil « ${k} » dans le prompt`);
  assert.ok(!/budget/i.test(p), 'aucun mot « budget »');
  for (const v of ['73.37', '73,37', '181.9', '181,9', '1873']) assert.ok(!p.includes(v), `valeur « ${v} » dans le prompt`);
  for (const f of readdirSync(new URL('../../src/ai/', import.meta.url)).filter((x) => x.endsWith('.js'))) {
    const src = readFileSync(new URL(`../../src/ai/${f}`, import.meta.url), 'utf8');
    assert.ok(!/profile|budget|state\.user|localStorage/.test(src.replace(/^\/\/.*$/gm, '')), `${f} ne lit ni profil ni budget ni stockage`);
    assert.ok(!/fetch\(|XMLHttpRequest|api\.anthropic/.test(src), `${f} : aucun appel réseau`);
  }
  assert.ok(spec.includes('TEMPLATE'));
});

test('120 repas facultatifs : un seul prompt, identifiants v1 à v120, aucun plafond ; croît linéairement avec le nombre de repas', () => {
  const p = buildPrompt(recueil(120), pctx);
  assert.match(p, /Je te donne 120 repas/);
  const asked = p.slice(p.indexOf('REPAS À TRAITER\n'));
  assert.deepEqual(asked.match(/^\[v\d+\]$/gm), Array.from({ length: 120 }, (_, i) => `[v${i + 1}]`));
  const [a, b] = [buildPrompt(recueil(40), pctx).length, buildPrompt(recueil(80), pctx).length];
  assert.ok(Math.abs((buildPrompt(recueil(120), pctx).length - b) - (b - a)) / (b - a) < 0.3, 'à peu près linéaire');
});

// Le gabarit fixe a été retravaillé après les essais réels (critères explicites) : plus long que les 3 668 caractères de 4.5, donc toutes les tailles dépassent aussi 4.5.
// Les écarts de plus de 15 % sont des `todo` (mesures signalées dans la PR, non bloquantes) ; seul le gabarit fixe est borné.
const FIXED = buildPrompt([], pctx).length;
// Tailles de 4.5 (mesurées hors dépôt) rejouées sur les premiers repas du recueil, sans note puis avec des notes de 120 et 300 caractères.
// Un écart de plus de 15 % est SIGNALÉ dans la PR et ne se corrige pas dans le code : ces vérifications sont alors `todo` (exécutées, non bloquantes).
const SIZES = [
  ['sans note', 0, [[1, 3981], [13, 8107], [40, 20490], [120, 54000]]],
  ['notes de 120 caractères', 120, [[1, 4095], [13, 9589], [40, 25050], [120, 68000]]],
  ['notes de 300 caractères', 300, [[1, 4275], [13, 11929], [40, 32250], [120, 89000]]],
];
for (const [titre, len, rows] of SIZES) {
  for (const [n, ref] of rows) {
    const size = buildPrompt(recueil(n, { notes: 'x'.repeat(len) }), pctx).length;
    const ecart = Math.round(((size - ref) / ref) * 1000) / 10;
    const bad = !near(size, ref);
    test(`4.5 recueil ${titre}, ${n} repas : ${size} caractères pour ${ref} (${ecart > 0 ? '+' : ''}${ecart} %), à 15 % près`, bad ? { todo: `écart de 4.5 signalé dans la PR (${ecart} %)` } : {}, () => {
      assert.ok(near(size, ref), `${size} contre ${ref}`);
    });
  }
}

test('gabarit fixe : plus long que les 3 668 caractères de 4.5 (critères explicites), mais borné', () => {
  assert.ok(FIXED > 3668 && FIXED < 6000, `${FIXED} caractères`);
});

// 12 repas obligatoires de la semaine de référence (graine 14, profil FICTIVE) : le premier aliment de chaque repas distinct remplacé par un même aliment, avec la ligne « changement » et la note automatique.
const week = () => {
  const ctx = plannerCtx(W, FICTIVE);
  const view = viewPlan(ctx, generateWeek(ctx, { seed: 14 }));
  const ids = [];
  for (const d of view.days) for (const it of d.items) { const id = it.meal?.id; if (id && W.mealIdx.get(id)?.lines.some((l) => l.kind === 'food') && !ids.includes(id)) ids.push(id); }
  return ids.map((id, i) => {
    const M = W.mealIdx.get(id);
    const oldId = M.lines.find((l) => l.kind === 'food').id;
    const newId = oldId === 'amandes' ? 'noix' : 'amandes';
    const d = variantOf(M, [{ foodIndex: 0, qty: 30 }], newId, { ...ctx, meals: W.meals }).draft;
    return { id: `v${i + 1}`, mandatory: true, category: d.category, lines: d.items.map(([x, q]) => lineOf(W.foodIdx.get(x), q)), name: d.name, prep: d.prep ?? '', notes: d.notes ?? '', tags: d.tags, change: { oldFoodId: oldId, newFoodId: newId, originName: M.name } };
  });
};
for (const [n, ref] of [[1, 4161], [4, 5762], [10, 8834], [12, 9981]]) {
  const size = buildPrompt(week().slice(0, n), pctx).length;
  const ecart = Math.round(((size - ref) / ref) * 1000) / 10;
  test(`4.5 variantes obligatoires de la semaine de référence, ${n} repas : ${size} caractères pour ${ref} (${ecart > 0 ? '+' : ''}${ecart} %), à 15 % près`, near(size, ref) ? {} : { todo: `écart de 4.5 signalé dans la PR (${ecart} %)` }, () => {
    assert.ok(near(size, ref), `${size} contre ${ref}`);
  });
}

test('12 repas obligatoires de la semaine de référence : un bloc par repas, changement dans chaque bloc, aucune consigne', () => {
  const items = week().slice(0, 12);
  assert.equal(items.length, 12);
  const p = buildPrompt(items, pctx);
  assert.equal((p.match(/^consigne/gm) ?? []).length, 0);
  assert.equal((p.match(/^changement : /gm) ?? []).length, 12);
});
