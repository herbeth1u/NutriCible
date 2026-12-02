// src/ai/prompt.js : le prompt à copier dans une IA : gabarit unique (5.5 des specs) et blocs de repas.
// Entrées : items `{ id, mandatory, category, lines:[{name, qty, unit}], name, prep, notes, tags, change?:{oldFoodId, newFoodId, originName}, near?:[{name, lines}] }` et ctx `{ config, foodIdx }`.
// Sorties : TEMPLATE, renderBlock, buildPrompt. Pur et déterministe : ne lit que les items et la config, jamais le profil, le budget ni le planning.

import { aiConfig, headerOf, qtyText } from './format.js';

/** Gabarit unique (5.5, retravaillé après les essais réels : critères « à corriger » explicites, aucun champ obligatoire) : seuls {N}, {TAGS} et {BLOCS} sont remplacés. */
export const TEMPLATE = [
  "Tu es un assistant de cuisine. Je te donne {N} repas. Pour chacun, tu vérifies quatre champs, dans cet ordre : nom, préparation, note, tags. Tu n'écris un champ que s'il est à corriger selon les critères ci-dessous ; sinon tu l'omets. Tu n'as besoin d'aucun autre contexte.",
  "",
  "RÈGLES",
  "1. Réponds UNIQUEMENT avec un seul bloc de code (entre triple accents graves) au format ci-dessous : aucun texte avant ni après.",
  "2. Ne calcule rien : l'application a déjà calculé les quantités et les calories. N'écris aucune calorie, aucun macronutriment. Si tu cites une quantité en g ou ml, recopie-la exactement depuis les ingrédients du repas ; sinon n'en cite pas. N'ajoute, ne retire et ne remplace aucun ingrédient. Les durées et températures de cuisson sont libres.",
  "3. Aucun champ n'est obligatoire, pour aucun repas. Pour chaque champ, applique les critères des règles 5 à 8 : si aucun critère « à corriger » n'est vrai, le champ est CORRECT et tu ne l'écris pas, pas même pour le recopier ; si un critère est vrai, le champ est À CORRIGER et tu l'écris. Une clé absente signifie « inchangé ». Dans le doute, le champ est correct.",
  "4. statut : écris « ameliorer » si tu écris au moins une clé parmi nom, preparation, note, tags ; écris « ok » si les quatre champs sont corrects, et alors n'écris rien d'autre que le statut. Chaque repas reçoit un bloc, même « ok ».",
  "5. nom (une seule ligne, 100 caractères au plus, sans guillemets) : à corriger seulement si (a) il contient une faute d'orthographe ou de grammaire, (b) il est « aucun », (c) il cite un aliment qui n'est pas dans les ingrédients, (d) le bloc a une ligne « changement » et il cite encore l'ancien aliment ou ne cite pas le nouveau, (e) il contient un reste technique de l'application : un suffixe « (variante) » ou « (copie) », éventuellement suivi d'un numéro (« … (variante) 2 »), ou un numéro en fin de nom. Dans le cas (e), le bloc a une ligne « repas voisins » : ce sont les noms DÉJÀ PRIS, avec leurs ingrédients. Ton nouveau nom doit (1) ne ressembler à aucun nom déjà pris, même au détail près d'une virgule ou d'une majuscule, (2) être différent de celui de chaque autre repas de ta réponse, (3) nommer l'ingrédient qui distingue ce repas de ses voisins (compare les ingrédients : celui qui est ajouté, retiré ou remplacé), sans numéro ni parenthèse technique. Exemple : si le voisin « Salade de riz et crevettes » a du riz et que ce repas a du quinoa, écris « Salade de quinoa et crevettes ». Si aucun ingrédient ne distingue ce repas de ses voisins, écris « ok » pour ce repas plutôt que de proposer un nom en double. Hors de ces cas (a) à (e), ne le reformule jamais pour l\'embellir ou le raccourcir.",
  "6. preparation (texte continu, pas de liste, 600 caractères au plus) : à corriger seulement si (a) elle est « aucune », (b) elle cite un aliment qui n'est pas dans les ingrédients ou oublie un ingrédient, (c) le bloc a une ligne « changement » et elle cite encore l'ancien aliment, ou sa cuisson, ses temps ou l'ordre de ses étapes ne conviennent pas au nouvel aliment, (d) elle contient une faute. Quand tu la corriges, ne change que le nécessaire.",
  "7. note (une phrase de 200 caractères au plus, aucune quantité, aucune calorie) : à corriger seulement si (a) le bloc a une ligne « changement » et la note actuelle contient « adapte-la si besoin » ou ne commence pas par « Variante de « <repas d'origine> » : <ancien aliment> remplacé par <nouvel aliment>. » : écris alors exactement cette phrase, suivie de « À vérifier : <raison> » seulement si la substitution te paraît douteuse en cuisine, (b) elle contredit les ingrédients ou la préparation, (c) elle contient une faute. N'invente jamais une note quand la note actuelle est « aucune » et que le bloc n'a pas de ligne « changement ».",
  "8. tags : écris la liste COMPLÈTE des tags du repas après ta correction, séparés par des virgules, uniquement parmi ceux-ci :",
  "{TAGS}",
  "Les tags sont à corriger seulement si (a) un tag actuel contredit manifestement sa définition d'après les ingrédients et la préparation, ou (b) la définition d'un tag absent est manifestement remplie. Écris « aucun » pour n'en garder aucun.",
  "9. Commence par la ligne « NUTRICIBLE REPAS v1 », garde les identifiants [v1], [v2]… tels que je les donne, un bloc par repas, et termine par la ligne « FIN ». Les seules clés autorisées sont statut, nom, preparation, note et tags, chacune au début d'une ligne et suivie de deux-points.",
  "",
  "EXEMPLE DE RÉPONSE ATTENDUE (pour quatre repas fictifs)",
  "```",
  "NUTRICIBLE REPAS v1",
  "[v1]",
  "statut: ok",
  "[v2]",
  "statut: ameliorer",
  "preparation: Faire revenir l'oignon 5 min, ajouter les lentilles et couvrir d'eau, cuire 20 min à feu doux, saler en fin de cuisson.",
  "[v3]",
  "statut: ameliorer",
  "nom: Bol de riz, saumon et edamame",
  "tags: Froid, À emporter",
  "[v4]",
  "statut: ameliorer",
  "nom: Salade de pâtes complètes, thon et courgette",
  "preparation: Cuire les pâtes, les rincer à l'eau froide, puis les mélanger avec le thon émietté et la courgette en dés.",
  "note: Variante de « Salade de riz, thon et concombre » : Riz remplacé par Pâtes complètes.",
  "FIN",
  "```",
  "",
  "REPAS À TRAITER",
  "{BLOCS}",
].join('\n');

const oneLine = (s) => String(s ?? '').replace(/\s*[\r\n]+\s*/g, ' ').trim();
const orWord = (s, word) => oneLine(s) || word;

/** Bloc d'un repas (5.5). `ctx.manualTags` (facultatif) restreint les tags actuels à la liste de la config, dans son ordre. `ctx.foodIdx` donne les noms de la ligne « changement ». */
export function renderBlock(item, ctx = {}) {
  const tags = Array.isArray(ctx.manualTags) ? ctx.manualTags.filter((t) => item.tags?.includes(t)) : [...(item.tags ?? [])];
  const out = [`[${item.id}]`];
  out.push(`catégorie : ${oneLine(item.category)}`);
  if (item.change) {
    const food = (id) => ctx.foodIdx?.get(id)?.name ?? id;
    out.push(`changement : ${food(item.change.oldFoodId)} → ${food(item.change.newFoodId)} (variante de « ${oneLine(item.change.originName)} »)`);
  }
  if (item.near?.length) out.push(`repas voisins (noms déjà pris) : ${item.near.map((n) => `« ${oneLine(n.name)} » (${n.lines.map((l) => `${l.name} ${qtyText(l.qty)} ${l.unit}`).join(' ; ')})`).join(' | ')}`);
  out.push(`ingrédients (pour une portion de la recette) : ${item.lines.map((l) => `${l.name} ${qtyText(l.qty)} ${l.unit}`).join(' ; ')}`);
  out.push(`nom actuel : ${orWord(item.name, 'aucun')}`);
  out.push(`préparation actuelle : ${orWord(item.prep, 'aucune')}`);
  out.push(`note actuelle : ${orWord(item.notes, 'aucune')}`);
  out.push(`tags actuels : ${tags.length ? tags.join(', ') : 'aucun'}`);
  return out.join('\n');
}

/**
 * Le prompt unique de tous les repas passés : aucun plafond de repas ni de caractères. Les identifiants sont ceux des items (v1, v2… dans l'ordre des blocs,
 * à défaut `v<rang>`) : la réponse est analysée contre les mêmes items. Les tags viennent de `config.manualTags` et de `config.ai.tagHints`.
 */
export function buildPrompt(items, ctx) {
  const cfg = aiConfig(ctx.config);
  const tags = cfg.allowedTags.map((t) => (cfg.tagHints[t] ? `- ${t} : ${cfg.tagHints[t]}` : `- ${t}`)).join('\n');
  const rc = { manualTags: cfg.allowedTags, foodIdx: ctx.foodIdx };
  const blocks = items.map((it, i) => renderBlock({ ...it, id: it.id ?? `v${i + 1}` }, rc)).join('\n\n');
  return TEMPLATE.replaceAll('NUTRICIBLE REPAS v1', headerOf(cfg.formatVersion)).replace('{N}', () => String(items.length)).replace('{TAGS}', () => tags).replace('{BLOCS}', () => blocks);
}
