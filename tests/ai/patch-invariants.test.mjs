// tests/ai/patch-invariants.test.mjs : invariants D1 à D7 de 5.9 des specs sur 100 tirages (repas perso et réponses valides aléatoires, tags compris), restitution exacte de l'annulation.
// Outils : tests/ai/perso.mjs (repas perso fictifs, réponses analysées fabriquées).
import test from 'node:test';
import assert from 'node:assert/strict';
import { STATUS } from '../../src/ai/format.js';
import { applyPatches, sigOf, undoPatches } from '../../src/ai/patch.js';
import { normalize } from '../../src/calc.js';
import { KEYS, OFFAL, W, baseNames, better, ctxOf, frozen, itemsOf, persoMeals, plan, sigsOf, totals } from './perso.mjs';

test('invariants D1 à D7 de 5.9 : 100 tirages de repas perso et de réponses valides aléatoires (tags compris)', () => {
  let s = 51;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const tagPool = [...W.config.manualTags, 'Maison'];
  const outside = (tags) => tags.filter((t) => !W.config.manualTags.includes(t));
  for (let run = 0; run < 100; run += 1) {
    const n = 1 + Math.floor(rnd() * 8);
    const meals = persoMeals(n, () => tagPool.filter(() => rnd() < 0.35));
    const items = itemsOf(meals);
    const sigs = sigsOf(meals);
    const replies = items.map((it) => {
      const r = rnd();
      if (r < 0.25) return [it.id, { statut: STATUS.OK }];
      if (r < 0.3) return null; // non mentionné
      const names = [...baseNames, ...meals.map((m) => m.name), 'Même nom', 'Même nom', it.name];
      return [it.id, { statut: STATUS.IMPROVE, ...(rnd() < 0.6 ? { nom: pick(names) } : {}), ...(rnd() < 0.5 ? { preparation: `Étapes ${run} ${it.id}.` } : {}), ...(rnd() < 0.5 ? { note: rnd() < 0.5 ? it.notes : `Astuce ${run}.` } : {}), ...(rnd() < 0.6 ? { tags: W.config.manualTags.filter(() => rnd() < 0.4) } : {}) }];
    }).filter(Boolean);
    const patches = plan(items, replies);
    const chosen = meals.filter(() => rnd() < 0.7).map((m) => m.id);
    const current = meals.map((m) => (rnd() < 0.15 ? { ...m, prep: `${m.prep} retouchée` } : m)); // modifiés entre-temps
    const r = applyPatches(current, patches, chosen, sigs, ctxOf(baseNames));
    const patched = new Set(patches.map((p) => p.ref));
    r.meals.forEach((m, i) => {
      const old = current[i];
      // D1 : totaux de resolveMeal identiques
      assert.deepEqual(totals(m), totals(old), `D1 ${m.id}`);
      // D2 : tout sauf name, prep, notes, tags est identique octet pour octet
      const rest = (x) => JSON.stringify(Object.fromEntries(Object.entries(x).filter(([k]) => !['name', 'prep', 'notes', 'tags'].includes(k))));
      assert.equal(rest(m), rest(old), `D2 ${m.id}`);
      assert.deepEqual(Object.keys(m).sort(), Object.keys(old).sort(), 'D7 : aucune clé ajoutée');
      assert.deepEqual(Object.keys(m).filter((k) => !KEYS.includes(k)), []);
      // D3 : ok, non mentionné, non coché, inchangé ou périmé : identique
      if (!r.applied.includes(m.id)) assert.equal(m, old, `D3 ${m.id}`);
      else assert.ok(patched.has(m.id) && chosen.includes(m.id) && sigs.get(m.id) === sigOf(old), `D3 : seul un repas coché, patché et non périmé change (${m.id})`);
      // D4 : tout tag écrit est dans manualTags ou déjà là ; les tags hors liste sont conservés
      for (const t of m.tags) assert.ok(W.config.manualTags.includes(t) || old.tags.includes(t), `D4 tag ${t}`);
      assert.deepEqual(outside(m.tags), outside(old.tags), 'D4 : tags hors liste conservés');
    });
    // D4 : le tag d'abats est toujours signalé quand il change
    for (const p of patches) { const m = r.meals.find((x) => x.id === p.ref); const o = current.find((x) => x.id === p.ref); if (r.applied.includes(p.ref)) assert.equal(m.tags.includes(OFFAL) !== o.tags.includes(OFFAL), p.patch.touchesOffal, 'D4 abats'); }
    // D5 : aucun nom en double (recueil + perso)
    const seen = new Set(baseNames.map(normalize));
    for (const m of r.meals) { const k = normalize(m.name); assert.ok(!seen.has(k), `D5 doublon « ${m.name} »`); seen.add(k); }
    // D6 : annuler restitue exactement les repas non modifiés depuis
    const after = new Map(r.applied.map((id) => [id, sigOf(r.meals.find((m) => m.id === id))]));
    assert.deepEqual(frozen(undoPatches(r.meals, r.before, after).meals), frozen(current), 'D6');
  }
});
