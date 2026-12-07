// tests/variants/store.test.mjs : le store de la substitution en masse (aperçu, contrôle des noms, application, annulation d'un niveau) et substitutionDraft.
// Store importé avec un stockage factice, comme tests/season-store.test.mjs ; profil FICTIF.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FICTIVE } from '../helpers.mjs';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data');
/** Données du projet sans les plats à manger en plusieurs fois (quiches) : ces tests lisent une semaine tirée sans paquet de parts. */
const load = async (file) => {
  const json = JSON.parse(await readFile(join(DATA, file), 'utf8'));
  if (Array.isArray(json.meals) && json.meals.some((m) => m.batchParts)) json.meals = json.meals.filter((m) => !m.batchParts);
  return json;
};
const memory = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => (memory.has(k) ? memory.get(k) : null), setItem: (k, v) => { memory.set(k, String(v)); }, removeItem: (k) => { memory.delete(k); } } });
const { generateWeek } = await import('../../src/planner.js');
let n = 0;
/** Store neuf avec un profil fictif et la semaine de graine 14 (mois de juillet). */
const boot = async () => {
  n += 1;
  memory.clear(); // chaque page repart d'un stockage vide
  const S = await import(`../../src/store.js?bulk=${n}`);
  await S.init(load);
  S.saveProfile(FICTIVE);
  S.setMonth(7);
  S.state.plan = generateWeek(S.plannerCtx.value, { seed: 14 });
  return S;
};
const planIds = (S) => S.state.plan.days.flatMap((d) => d.meals.map((m) => m[1]));
const used = (S, id) => S.usageOf(id).length;

test('aperçu : une variante par repas distinct, drapeau offSeason, pastilles de candidats', async () => {
  const S = await boot();
  const { variants, month } = S.bulkPreview('concombre', 'courgette');
  assert.equal(month, 7);
  assert.equal(variants.length, new Set(S.usageOf('concombre').map((r) => r.mealId)).size);
  assert.ok(variants.every((v) => v.status === 'ok' && v.checked && typeof v.offSeason === 'boolean'));
  const badges = S.bulkBadges('concombre');
  assert.ok(!badges.has('concombre'));
  assert.ok([...badges.values()].every((b) => b.every((x) => /^(hors saison en juillet|déjà dans \d+ repas)$/.test(x))));
  const ids = [...badges.entries()].filter(([, b]) => b.some((x) => x.startsWith('déjà dans')));
  assert.ok(ids.length > 0, 'des candidats déjà présents dans les repas concernés');
  S.setMonth(null);
  S.state.plan.month = null;
  assert.ok([...S.bulkBadges('concombre').values()].flat().every((x) => !x.startsWith('hors saison')), 'sans mois du planning, pas de pastille de saison');
  assert.equal(S.bulkTotal('concombre') > 0, true);
});

test('bulkIssues : nom vide, trop long, déjà pris (repas ou autre ligne cochée) ; lignes réutilisées, décochées ou impossibles ignorées', async () => {
  const S = await boot();
  const { variants } = S.bulkPreview('concombre', 'courgette');
  const rows = variants.map((v) => ({ ...v, draft: { ...v.draft } }));
  assert.equal(S.bulkIssues(rows).size, 0);
  rows[0].draft.name = '   ';
  rows[1].draft.name = 'x'.repeat(S.config.value.variants.nameMax + 1);
  rows[2].draft.name = S.meals.value[0].name;
  rows[3].draft.name = 'Salade unique';
  rows[4].draft.name = 'salade UNIQUE';
  const issues = S.bulkIssues(rows);
  assert.deepEqual([...issues.keys()], [rows[0].key, rows[1].key, rows[2].key, rows[4].key]);
  rows[0].checked = false;
  rows[1].reuseId = 'x';
  rows[2].status = 'impossible';
  assert.deepEqual([...S.bulkIssues(rows).keys()], [rows[4].key]);
});

test('application : repas créés, occurrences remplacées, liste recalculée, UN seul niveau d\'annulation, toast et boîtes fermées', async () => {
  const S = await boot();
  const before = planIds(S);
  const nMeals = S.state.user.meals.length;
  const { variants } = S.bulkPreview('concombre', 'courgette');
  S.pushDialog('bulkPreview', {});
  assert.equal(S.applyBulkSubstitution('concombre', variants), true);
  assert.equal(S.state.user.meals.length, nMeals + variants.length);
  assert.equal(used(S, 'concombre'), 0);
  assert.equal(planIds(S).filter((id, i) => id !== before[i]).length, variants.reduce((k, v) => k + v.occurrences.length, 0), 'seules les occurrences concernées changent');
  assert.equal(S.state.ui.dialogs.length, 0);
  const replaced = variants.reduce((k, v) => k + v.occurrences.length, 0);
  assert.equal(S.state.ui.toast, `${variants.length} variantes enregistrées, ${replaced} repas remplacés dans le planning. Annuler (en-tête du Planificateur) défait le remplacement.`);
  assert.equal(S.state.planUndo.label, 'substitution de concombre');
  const created = S.state.user.meals.slice(nMeals);
  assert.ok(created.every((m) => !/\(variante\)/.test(m.name) && m.origin === undefined && m.variant === ''));
  assert.equal(S.undoPlan(), true);
  assert.deepEqual(planIds(S), before, 'un seul « Annuler » rend la semaine d\'avant');
  assert.equal(S.undoPlan(), false, 'pas de second niveau');
  assert.equal(S.state.user.meals.length, nMeals + variants.length, 'les variantes restent des repas perso');
});

test('application : rien de coché, ou rien à remplacer : aucun repas créé, planning et annulation inchangés', async () => {
  const S = await boot();
  const plan = S.state.plan;
  const nMeals = S.state.user.meals.length;
  const { variants } = S.bulkPreview('concombre', 'courgette');
  assert.equal(S.applyBulkSubstitution('concombre', variants.map((v) => ({ ...v, checked: false }))), false);
  assert.equal(S.applyBulkSubstitution('concombre', variants.map((v) => ({ ...v, occurrences: [{ dayIndex: 6, mealIndex: 99 }] }))), false);
  assert.equal(S.state.plan, plan);
  assert.equal(S.state.user.meals.length, nMeals);
  assert.equal(S.state.planUndo, null);
});

test('application : une variante réutilisée ne crée aucun repas ; le nom édité est celui qui est enregistré', async () => {
  const S = await boot();
  const first = S.bulkPreview('concombre', 'courgette').variants.map((v, i) => ({ ...v, draft: { ...v.draft, name: i === 0 ? '  Ma variante renommée  ' : v.draft.name } }));
  S.applyBulkSubstitution('concombre', first);
  assert.ok(S.state.user.meals.some((m) => m.name === 'Ma variante renommée'), 'nom édité, espaces retirés');
  S.undoPlan();
  const nMeals = S.state.user.meals.length;
  const again = S.bulkPreview('concombre', 'courgette').variants;
  assert.ok(again.every((v) => v.reuseId));
  assert.equal(S.applyBulkSubstitution('concombre', again), true);
  assert.equal(S.state.user.meals.length, nMeals, 'tout est réutilisé');
  assert.match(S.state.ui.toast, /^Aucune variante créée, \d+ repas remplacés/);
});

test('substitutionDraft : mêmes nom, note et brouillon que variantOf, champ variant vide, plus de « (variante) »', async () => {
  const S = await boot();
  const m = S.mealIdx.value.get('dej-gros-riz-poulet-haricots');
  const i = m.lines.filter((l) => l.kind === 'food').findIndex((l) => l.id === 'riz-complet');
  const d = S.substitutionDraft(m, i, 'pates-completes', 104);
  assert.equal(d.id, null);
  assert.equal(d.name, 'Grande salade de pâtes complètes poulet haricots rouges et avocat');
  assert.equal(d.variant, '');
  assert.match(d.notes, /^Variante de « .+ » : .+ remplacé par .+\. La préparation décrit le repas d'origine : adapte-la si besoin\.$/);
  assert.deepEqual(d.items[i], ['pates-completes', 104]);
  assert.deepEqual(d.tags, m.manualTags);
  assert.equal(d.prep, m.prep);
  const dup = S.duplicateDraft(m);
  assert.equal(dup.name, `${m.name} (copie)`);
  assert.equal(dup.variant, m.variant);
  assert.equal(S.findIdentical(d), null);
});
