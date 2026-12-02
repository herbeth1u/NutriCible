// tests/ai/store.test.mjs : la couche magasin de l'IA (aiLines, variantsItems/Prompt/Reply, formAiItem, aiReply) : cas 38 à 41, 50 et 70 à 73 de 8 des specs.
// Store importé avec un stockage factice, comme tests/variants/store.test.mjs ; profil FICTIF. Aucun appel réseau : `fetch` est neutralisé.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fillDraft } from '../../src/ai/patch.js';
import { FICTIVE } from '../helpers.mjs';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data');
const load = async (file) => JSON.parse(await readFile(join(DATA, file), 'utf8'));
const memory = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => (memory.has(k) ? memory.get(k) : null), setItem: (k, v) => { memory.set(k, String(v)); }, removeItem: (k) => { memory.delete(k); } } });
const { generateWeek } = await import('../../src/planner.js');
const C = await import('../../src/calc.js');
let n = 0;
const boot = async () => {
  n += 1;
  memory.clear();
  const S = await import(`../../src/store.js?ai=${n}`);
  await S.init(load);
  S.saveProfile(FICTIVE);
  S.setMonth(7);
  S.state.plan = generateWeek(S.plannerCtx.value, { seed: 14 });
  return S;
};
const H = 'NUTRICIBLE REPAS v1';
const block = (id, o = {}) => [`[${id}]`, `statut: ${o.statut ?? 'ameliorer'}`, `nom: ${o.nom ?? `Nom ${id}`}`, `preparation: ${o.prep ?? `Cuire ${id}.`}`, `note: ${o.note ?? `Astuce ${id}.`}`, ...(o.tags !== undefined ? [`tags: ${o.tags}`] : [])].join('\n');
const reply = (...b) => [H, ...b, 'FIN'].join('\n');
/** Brouillon de formulaire : un repas du recueil dupliqué. */
const formDraft = (S, i = 0) => { const d = S.duplicateDraft(S.meals.value.find((m) => m.lines.some((l) => l.kind === 'food'))); return { ...d, name: `Copie ${i}`, category: d.category || 'Dîner' }; };

test('aucun appel réseau : la couche IA du magasin n\'appelle jamais fetch', async () => {
  const S = await boot();
  const real = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('appel réseau interdit'); };
  try {
    const { variants } = S.bulkPreview('concombre', 'courgette');
    S.variantsReply(variants, reply(...variants.map((_, i) => block(`v${i + 1}`))));
    S.formAiItem(formDraft(S));
  } finally { globalThis.fetch = real; }
});

test('cas 38 : le formulaire (création, duplication, édition) a un repas obligatoire ; sans ingrédient, pas de prompt', async () => {
  const S = await boot();
  const d = formDraft(S);
  const it = S.formAiItem(d);
  assert.equal(it.mandatory, true);
  assert.equal(it.id, 'v1');
  assert.ok(it.lines.length > 0);
  assert.equal(S.formAiItem({ ...d, items: [], internal: [] }), null);
  const p = S.aiPrompt([it]);
  assert.match(p, /\[v1\]/);
  const r = S.aiReply([it], reply(block('v1', { nom: 'Bol du soir', tags: 'Chaud' })));
  assert.equal(r.ok, true);
  assert.equal(r.patches.length, 1);
  assert.equal(r.patches[0].patch.name, 'Bol du soir');
});

test('cas 39 : le prompt lit le brouillon courant (nom, préparation, ingrédients)', async () => {
  const S = await boot();
  const d = formDraft(S);
  const p1 = S.aiPrompt([S.formAiItem(d)]);
  const p2 = S.aiPrompt([S.formAiItem({ ...d, name: 'Mon nom du moment', prep: 'Ma préparation du moment' })]);
  assert.ok(!p1.includes('Mon nom du moment') && p2.includes('Mon nom du moment') && p2.includes('Ma préparation du moment'));
  const first = d.items[0];
  const d3 = { ...d, items: [[first[0], first[1] * 2], ...d.items.slice(1)] };
  assert.notEqual(S.aiPrompt([S.formAiItem(d3)]), p1, 'une quantité modifiée change le prompt');
  assert.ok(S.aiLines(d3)[0].qty > S.aiLines(d)[0].qty);
});

test('cas 40 : une réponse appliquée ne change que nom, préparation, note et tags ; mêmes champs enregistrés, mêmes totaux resolveMeal', async () => {
  const S = await boot();
  const d = { ...formDraft(S), id: null };
  const it = S.formAiItem(d);
  const r = S.aiReply([it], reply(block('v1', { nom: 'Bol complet', prep: 'Mélanger.', note: 'Se garde 2 jours.', tags: 'Froid, Plaisir' })));
  assert.equal(r.ok, true);
  const out = fillDraft(d, r.patches[0].patch);
  assert.deepEqual(Object.keys(out).sort(), Object.keys(d).sort(), 'aucun champ ajouté');
  for (const k of Object.keys(d)) if (!['name', 'prep', 'notes', 'tags'].includes(k)) assert.deepEqual(out[k], d[k], k);
  assert.deepEqual([out.name, out.prep, out.notes], ['Bol complet', 'Mélanger.', 'Se garde 2 jours.']);
  assert.ok(out.tags.includes('Froid') && out.tags.includes('Plaisir'));
  const idA = S.saveMeal({ ...d, id: 'a' }); const idB = S.saveMeal({ ...out, id: 'b' });
  const [a, b] = [idA, idB].map((id) => S.meals.value.find((m) => m.id === id));
  assert.deepEqual(Object.keys(S.state.user.meals.find((m) => m.id === 'b')).sort(), Object.keys(S.state.user.meals.find((m) => m.id === 'a')).sort());
  assert.deepEqual(b.totals, a.totals);
  assert.equal(b.kcal ?? b.totals.kcal, a.kcal ?? a.totals.kcal);
});

test('cas 41 : une réponse refusée n\'applique rien (aucun changement, erreurs rendues) ; cas 71 : statut ok sur un repas obligatoire accepté, sans changement', async () => {
  const S = await boot();
  const it = S.formAiItem(formDraft(S));
  const r = S.aiReply([it], reply('[v1]\nstatut: ok'));
  assert.equal(r.ok, true, 'aucun champ obligatoire : « ok » = tout est correct');
  assert.deepEqual(r.patches, []);
  const bad = S.aiReply([it], reply(block('v1', { nom: 'x'.repeat(121) })));
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.patches, []);
  assert.ok(bad.errors.some((e) => /nom trop long/.test(e)), JSON.stringify(bad.errors));
});

test('cas 50 : le nom de l\'IA remplace le nom automatique (fillDraft) ; le brouillon d\'origine n\'est pas modifié', async () => {
  const S = await boot();
  const d = formDraft(S);
  const r = S.aiReply([S.formAiItem(d)], reply(block('v1', { nom: 'Nom de l\'IA' })));
  const out = fillDraft(d, r.patches[0].patch);
  assert.equal(out.name, 'Nom de l\'IA');
  assert.equal(d.name, 'Copie 0');
});

test('cas 70 : réponse coupée (pas de FIN) : incomplète, aucune erreur, aucun changement, dernier bloc jamais retenu', async () => {
  const S = await boot();
  const { variants } = S.bulkPreview('concombre', 'courgette');
  assert.ok(variants.length >= 2, 'au moins deux variantes pour couper entre deux');
  const items = S.variantsItems(variants);
  const cut = [H, block('v1'), block('v2')].join('\n');
  const r = S.variantsReply(variants, cut);
  assert.equal(r.ok, false);
  assert.equal(r.complete, false);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.patches, []);
  assert.equal(r.total, items.length);
  assert.ok(!r.replies.has('v2'), 'le dernier bloc reçu n\'est jamais retenu');
});

test('cas 72 : un tag d\'abats ajouté ou retiré est accepté et signalé (touchesOffal) ; la config du Planificateur n\'est pas touchée', async () => {
  const S = await boot();
  const offal = S.config.value.planner.rules.offalTag;
  assert.ok(offal);
  const before = JSON.stringify(S.state.plan);
  const it = S.formAiItem(formDraft(S));
  const r = S.aiReply([it], reply(block('v1', { tags: offal })));
  assert.equal(r.ok, true);
  assert.equal(r.patches[0].patch.touchesOffal, true);
  assert.equal(JSON.stringify(S.state.plan), before, 'un planning déjà généré ne change jamais');
  const r2 = S.aiReply([it], reply(block('v1', { tags: 'Froid' })));
  assert.equal(r2.patches[0].patch.touchesOffal, false);
});

test('cas 73 : variantes en masse : les tags de l\'IA remplacent ceux du brouillon, rattachés à la bonne ligne (ref) ; une ligne réutilisée ou décochée n\'est pas envoyée', async () => {
  const S = await boot();
  const { variants } = S.bulkPreview('concombre', 'courgette');
  const rows = variants.map((v) => ({ ...v, draft: { ...v.draft, tags: [...(v.draft.tags ?? [])] } }));
  rows[0].checked = false;
  const items = S.variantsItems(rows);
  assert.equal(items.length, rows.length - 1);
  assert.deepEqual(items.map((i) => i.id), items.map((_, i) => `v${i + 1}`));
  assert.ok(items.every((i) => i.mandatory && i.ref && i.change.oldFoodId === 'concombre' && i.change.newFoodId === 'courgette'));
  const text = reply(...items.map((i) => block(i.id, { nom: `IA ${i.id}`, tags: 'Sans cuisson' })));
  const r = S.variantsReply(rows, text);
  assert.equal(r.ok, true, r.errors.join(' | '));
  assert.equal(r.patches.length, items.length);
  for (const p of r.patches) {
    const row = rows.find((x) => x.key === p.ref);
    const out = fillDraft(row.draft, p.patch);
    assert.deepEqual(out.tags, [...row.draft.tags.filter((t) => !S.config.value.manualTags.includes(t)), 'Sans cuisson'], 'tags hors liste conservés, puis ceux de l\'IA');
    assert.equal(out.name, `IA ${p.id}`);
  }
  assert.ok(S.variantsPrompt(rows).includes('REPAS À TRAITER'));
});

test('les champs retouchés depuis la copie du prompt sont écartés quand la réponse est identique (items actuels)', async () => {
  const S = await boot();
  const it = S.formAiItem(formDraft(S));
  const current = { ...it, name: 'Nom A' };
  const r = S.aiReply([it], reply(block('v1', { nom: 'Nom A', prep: it.prep || 'Cuire.', note: it.notes || 'Note.' })), [current]);
  assert.equal(r.ok, true);
  assert.ok(r.patches.every((p) => p.patch.name === undefined), 'nom déjà identique : écarté');
});
