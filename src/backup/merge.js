// src/backup/merge.js — fusion d'une sauvegarde dans les données courantes (conflits, renommages, remplacement complet).
// Entrées : les données courantes, les données de la sauvegarde relue, la stratégie, les noms réservés par le recueil.
// Sorties : uid, mergeBackup.

import { normalize } from '../calc.js';

export const uid = (prefix) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

function uniqueName(name, taken) {
  let n = `${name} (importé)`;
  for (let i = 2; taken.has(normalize(n)); i += 1) n = `${name} (importé ${i})`;
  return n;
}

/**
 * Fusion d'une sauvegarde dans les données courantes.
 * strategy : 'replace-all' (tout remplacer), ou en cas de conflit de nom/identifiant :
 *   'keep' (garder l'existant), 'replace' (remplacer par la sauvegarde), 'rename' (importer en renommant).
 * reserved : noms déjà pris par le recueil ({foods:Set, meals:Set} de noms normalisés) ; un conflit avec le recueil
 * se résout toujours par un renommage.
 */
export function mergeBackup(current, incoming, strategy = 'keep', reserved = {}) {
  if (strategy === 'replace-all') return { user: structuredClone(incoming), report: { mode: 'replace-all' } };
  const user = structuredClone(current);
  const report = { addedFoods: 0, skippedFoods: 0, replacedFoods: 0, renamedFoods: 0, addedMeals: 0, skippedMeals: 0, replacedMeals: 0, renamedMeals: 0 };
  const idMap = new Map();
  const reservedFoods = reserved.foods ?? new Set();
  const reservedMeals = reserved.meals ?? new Set();

  const take = (kind, list, item, reservedSet, rep) => {
    const key = normalize(item.name);
    const same = list.find((x) => x.id === item.id) ?? list.find((x) => normalize(x.name) === key);
    const clash = reservedSet.has(key);
    if (!same && !clash) { list.push(item); idMap.set(item.id, item.id); report[`added${rep}`] += 1; return; }
    const strat = clash && !same ? 'rename' : strategy;
    if (strat === 'keep') { idMap.set(item.id, same.id); report[`skipped${rep}`] += 1; }
    else if (strat === 'replace') { Object.assign(same, { ...item, id: same.id }); idMap.set(item.id, same.id); report[`replaced${rep}`] += 1; }
    else {
      const taken = new Set([...list.map((x) => normalize(x.name)), ...reservedSet]);
      const copy = { ...item, id: uid(kind), name: uniqueName(item.name, taken) };
      list.push(copy); idMap.set(item.id, copy.id); report[`renamed${rep}`] += 1;
    }
  };

  for (const f of incoming.foods) take('food', user.foods, f, reservedFoods, 'Foods');
  const remap = (id) => idMap.get(id) ?? id;
  for (const m of incoming.meals) take('meal', user.meals, { ...m, items: m.items.map(([id, g]) => [remap(id), g]) }, reservedMeals, 'Meals');

  // « Ma journée » et planning : suivent les repas renommés ; une sauvegarde qui n'en contient pas (null) ne remplace rien ;
  // en mode « garder l'existant », l'importé ne prend la place que d'une journée vide ou d'une absence de planning.
  // Les retouches de quantités suivent aussi les renommages (repas et aliments) ; la clé reste absente quand il n'y en avait pas. En mode
  // « garder l'existant », un repas importé peut être rabattu sur un repas de recette différente : la garde foodId de la lecture ignore alors
  // les retouches qui ne correspondent plus.
  const remapDayTweaks = (list) => list.map(([line, foodId, grams]) => [line, remap(foodId), grams]);
  if (incoming.day && (strategy !== 'keep' || !user.day?.items.length)) {
    user.day = { ...incoming.day, items: incoming.day.items.map((it) => ({ ...it, meal: remap(it.meal), ...(it.tweaks ? { tweaks: remapDayTweaks(it.tweaks) } : {}) })) };
  }
  // Les repas retirés (`removed`) suivent les repas renommés comme les repas du planning (`meals`).
  if (incoming.plan && (strategy !== 'keep' || !user.plan)) {
    const remapPairs = (list) => (list ?? []).map(([slot, id]) => [slot, remap(id)]);
    const remapPlanTweaks = (list) => list.map(([slot, id, line, foodId, grams]) => [slot, remap(id), line, remap(foodId), grams]);
    user.plan = { ...incoming.plan, days: incoming.plan.days.map((d) => ({ ...d, meals: remapPairs(d.meals), removed: remapPairs(d.removed), ...(d.tweaks ? { tweaks: remapPlanTweaks(d.tweaks) } : {}) })) };
  }

  // Semaine type : l'importée l'emporte quand elle est personnalisée ; en mode « garder l'existant », seulement si l'existante est celle d'origine.
  if (incoming.week && (strategy !== 'keep' || !user.week)) user.week = incoming.week.map((w) => ({ ...w }));

  for (const [id, patch] of Object.entries(incoming.foodEdits)) if (strategy !== 'keep' || !(id in user.foodEdits)) user.foodEdits[id] = patch;
  user.deletedFoods = [...new Set([...user.deletedFoods, ...incoming.deletedFoods])];
  for (const [mealId, map] of Object.entries(incoming.replacements)) {
    const mapped = Object.fromEntries(Object.entries(map).map(([k, v]) => [k, remap(v)]));
    user.replacements[mealId] = strategy === 'keep' ? { ...mapped, ...(user.replacements[mealId] ?? {}) } : { ...(user.replacements[mealId] ?? {}), ...mapped };
  }
  // Profil champ par champ ; les 4 raccourcis de calories actives (`activeShortcuts`) se fusionnent un par un, avec la même règle.
  const mergeField = (target, k, v) => {
    const empty = target[k] === null || target[k] === '';
    if (v !== null && v !== '' && (empty || strategy !== 'keep')) target[k] = v;
  };
  for (const [k, v] of Object.entries(incoming.profile)) {
    if (k !== 'activeShortcuts') { mergeField(user.profile, k, v); continue; }
    user.profile.activeShortcuts = [...(user.profile.activeShortcuts ?? [null, null, null, null])];
    v.forEach((x, i) => mergeField(user.profile.activeShortcuts, i, x));
  }
  return { user, report };
}
