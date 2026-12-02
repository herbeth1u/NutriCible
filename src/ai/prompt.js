// src/ai/prompt.js : le prompt à copier dans une IA : gabarit unique (5.5 des specs) et blocs de repas (une ligne « consigne » seulement pour un repas obligatoire).
// Entrées : items `{ id, mandatory, category, lines:[{name, qty, unit}], name, prep, notes, tags, change?:{oldFoodId, newFoodId, originName} }` et ctx `{ config, foodIdx }`.
// Sorties : TEMPLATE, renderBlock, buildPrompt. Pur et déterministe : ne lit que les items et la config, jamais le profil, le budget ni le planning.

import { aiConfig, headerOf, qtyText } from './format.js';

/** Gabarit exact de 5.5 : seuls {N}, {TAGS} et {BLOCS} sont remplacés, le reste est recopié tel quel. */
export const TEMPLATE = [
  "Tu es un assistant de cuisine. Je te donne {N} repas, déjà rédigés ou à rédiger. Pour chacun, décide s'il est déjà correct ou s'il mérite d'être amélioré (nom, préparation, note, tags), puis réponds. Tu n'as besoin d'aucun autre contexte.",
  "",
  "RÈGLES",
  "1. Réponds UNIQUEMENT avec un seul bloc de code (entre triple accents graves) au format ci-dessous : aucun texte avant ni après.",
  "2. Ne calcule rien : l'application a déjà calculé les quantités et les calories. N'écris aucune calorie, aucun macronutriment. Si tu cites une quantité en g ou ml, recopie-la exactement depuis les ingrédients du repas ; sinon n'en cite pas. N'ajoute, ne retire et ne remplace aucun ingrédient. Les durées et températures de cuisson sont libres.",
  "3. statut : « ok » = le repas est déjà correct (nom clair, préparation complète et cohérente avec les ingrédients, note utile s'il y en a une) : ne reformule pas pour reformuler, et dans le doute écris « ok ». « ameliorer » = tu apportes un vrai changement. Un repas dont le bloc porte la ligne « consigne : à renseigner obligatoirement » ne peut jamais être « ok » : écris « ameliorer » avec les trois clés nom, preparation et note.",
  "4. Pour un repas « ok », n'écris rien d'autre que son statut. Pour un repas « ameliorer », n'écris que les clés que tu changes (les trois clés nom, preparation et note pour un repas à renseigner obligatoirement) ; une clé absente signifie « inchangé ».",
  "5. nom : en français, une seule ligne, 100 caractères au plus, sans guillemets. Pars du « nom actuel » et ne le change que s'il est faux, vague, grammaticalement incorrect ou s'il ne cite pas les aliments principaux. Si le bloc a une ligne « changement », garde le nom du nouvel aliment.",
  "6. preparation : texte continu (pas de liste), 600 caractères au plus. Corrige, complète ou clarifie la préparation actuelle sans changer les ingrédients ; écris-la si elle manque. Si le bloc a une ligne « changement », adapte-la au nouvel aliment (cuisson, temps, ordre des étapes) et ne mentionne plus l'ancien.",
  "7. note : une phrase de 200 caractères au plus, un conseil pratique (conservation, accompagnement, astuce) ; aucune quantité, aucune calorie ; garde la note actuelle si elle est bonne. Si le bloc a une ligne « changement », dis ce qui a changé sur le modèle « Variante de « <repas d'origine> » : <ancien aliment> remplacé par <nouvel aliment>. » et ajoute « À vérifier : <raison> » seulement si la substitution te paraît douteuse en cuisine.",
  "8. tags : la liste COMPLÈTE des tags du repas après ton changement, séparés par des virgules, uniquement parmi ceux-ci :",
  "{TAGS}",
  "N'écris cette clé que si tu ajoutes ou retires au moins un tag ; ne retire un tag que s'il est manifestement faux ; écris « aucun » pour n'en garder aucun.",
  "9. Commence par la ligne « NUTRICIBLE REPAS v1 », garde les identifiants [v1], [v2]… tels que je les donne, un bloc par repas, et termine par la ligne « FIN ». Les seules clés autorisées sont statut, nom, preparation, note et tags, chacune au début d'une ligne et suivie de deux-points.",
  "",
  "EXEMPLE DE RÉPONSE ATTENDUE (pour trois repas fictifs)",
  "```",
  "NUTRICIBLE REPAS v1",
  "[v1]",
  "statut: ok",
  "[v2]",
  "statut: ameliorer",
  "preparation: Faire revenir l'oignon 5 min, ajouter les lentilles et couvrir d'eau, cuire 20 min à feu doux, saler en fin de cuisson.",
  "note: Se conserve trois jours au frais.",
  "[v3]",
  "statut: ameliorer",
  "nom: Bol de riz, saumon et edamame",
  "tags: Froid, À emporter",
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
  if (item.mandatory) out.push('consigne : à renseigner obligatoirement');
  out.push(`catégorie : ${oneLine(item.category)}`);
  if (item.change) {
    const food = (id) => ctx.foodIdx?.get(id)?.name ?? id;
    out.push(`changement : ${food(item.change.oldFoodId)} → ${food(item.change.newFoodId)} (variante de « ${oneLine(item.change.originName)} »)`);
  }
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
