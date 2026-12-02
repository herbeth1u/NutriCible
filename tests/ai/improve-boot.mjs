// tests/ai/improve-boot.mjs : outils communs des tests du magasin « Améliorer mes repas » (lot D) ; ce fichier n'est pas un test.
// Store importé avec un stockage factice, comme tests/ai/store.test.mjs ; profil FICTIF.
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FICTIVE } from '../helpers.mjs';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data');
const load = async (file) => JSON.parse(await readFile(join(DATA, file), 'utf8'));
export const memory = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => (memory.has(k) ? memory.get(k) : null), setItem: (k, v) => { memory.set(k, String(v)); }, removeItem: (k) => { memory.delete(k); } } });
let n = 0;
export const boot = async () => {
  n += 1;
  memory.clear();
  const S = await import(`../../src/store.js?improve=${n}`);
  await S.init(load);
  S.saveProfile(FICTIVE);
  S.setMonth(7);
  return S;
};
export const H = 'NUTRICIBLE REPAS v1';
export const reply = (...b) => [H, ...b, 'FIN'].join('\n');
export const block = (id, o = {}) => [`[${id}]`, `statut: ${o.statut ?? 'ameliorer'}`, ...(o.nom ? [`nom: ${o.nom}`] : []), ...(o.prep ? [`preparation: ${o.prep}`] : []), ...(o.note ? [`note: ${o.note}`] : []), ...(o.tags !== undefined ? [`tags: ${o.tags}`] : [])].join('\n');
/** `count` repas perso dupliqués du recueil (noms et catégories variés), avec une préparation et une note. */
export const addPerso = (S, count, { prefix = 'Perso' } = {}) => {
  const bases = S.meals.value.filter((m) => m.origin === 'recueil' && m.lines.some((l) => l.kind === 'food'));
  return Array.from({ length: count }, (_, i) => { const d = S.duplicateDraft(bases[i % bases.length]); return S.saveMeal({ ...d, name: `${prefix} ${String(i).padStart(3, '0')}`, prep: `Préparation ${i}.`, notes: `Note ${i}.`, tags: i % 3 === 0 ? ['Chaud'] : [] }); });
};
export const json = (x) => JSON.stringify(x);
export const copy = (S) => JSON.parse(json(S.state.user.meals));
/** Boîte de l'onglet Repas : prompt copié (`sent` = les items), réponse analysée, tout coché. */
export const analyze = (S, text) => { const { items } = S.improveItems(); const r = S.improveReply(items, text, items); return { items, r, pv: S.improvePreview(items.map((it) => it.ref)) }; };

