// src/components/planner/BulkPreviewDialog.js — « Substituer partout » : aperçu d'une variante par repas distinct, modifiable avant application.
// Entrées : props `foodId`, `newFoodId`, `basis` ; `S.bulkPreview` (lue une fois à l'ouverture : les modifications restent locales), `S.bulkIssues` (contrôle des noms).
// Sorties : « Appliquer » → `S.applyBulkSubstitution` (crée les variantes cochées, remplace dans le planning, ferme toutes les boîtes) ; « Annuler » ne change rien.
// Volet IA facultatif (AiReplyPanel) : une réponse acceptée remplit nom, préparation, note et tags des brouillons ; rien n'est enregistré avant « Appliquer ».
import { computed, reactive } from '../../vue.js';
import * as C from '../../calc.js';
import * as S from '../../store.js';
import { MONTH_NAMES } from '../../season.js';
import { fillDraft } from '../../ai/patch.js';
import Modal from '../common/Modal.js';
import AiReplyPanel from '../common/AiReplyPanel.js';

export default {
  components: { Modal, AiReplyPanel },
  props: { foodId: String, newFoodId: String, basis: String },
  emits: ['close'],
  setup(props) {
    const preview = S.bulkPreview(props.foodId, props.newFoodId, props.basis);
    const rows = reactive(preview.variants.map((v) => ({ ...v, draft: { ...v.draft, tags: [...(v.draft.tags ?? [])] }, ai: false, aiOffal: false })));
    const issues = computed(() => S.bulkIssues(rows));
    const food = (id) => S.foodIdx.value.get(id);
    const days = S.planView.value?.days ?? [];
    // Quantités à la portion de la recette, dans l'état de pesée de la fiche : « 86 g de riz complet ».
    const shown = (id, q) => { const f = food(id); return `${C.fmtQty(f?.convertible ? C.convertQty(f, q, f.state, C.weighState(f)) : q)} ${C.unitOf(f)} de ${f?.name ?? id}`.replace(/ de (?=[aeiouyàâéèêîôûœ])/i, " d'"); };
    const change = (v) => v.lines.map((l) => `${shown(v.foodId, l.oldQty)} → ${l.newQty === null ? 'équivalence impossible' : shown(v.newFoodId, l.newQty)}`);
    const where = (v) => v.occurrences.map((o, i) => { const d = days[o.dayIndex]; const s = `${d?.label ?? ''} ${(d?.items[o.mealIndex]?.slot ?? '').toLowerCase()}`.trim(); return i ? s.toLowerCase() : s; }).join(', ');
    const pills = (v) => [
      v.reuseId && 'réutilisée',
      v.status === 'deja-present' && `${food(v.newFoodId)?.name ?? 'Cet aliment'} est déjà dans ce repas : les deux lignes seraient conservées`,
      v.offSeason && `hors saison en ${MONTH_NAMES[preview.month - 1]}`,
      v.status === 'impossible' && 'équivalence impossible',
      v.ai && "texte de l'IA",
      v.aiOffal && 'modifie la règle des abats du Planificateur',
    ].filter(Boolean);
    const count = computed(() => {
      const on = rows.filter((v) => v.checked && v.status !== 'impossible');
      return { create: on.filter((v) => !v.reuseId).length, reuse: on.filter((v) => v.reuseId).length, ignored: rows.length - on.length };
    });
    const summary = computed(() => `${count.value.create} ${count.value.create > 1 ? 'variantes' : 'variante'} à créer · ${count.value.reuse} ${count.value.reuse > 1 ? 'réutilisées' : 'réutilisée'} · ${count.value.ignored} ${count.value.ignored > 1 ? 'ignorées' : 'ignorée'}`);
    const canApply = computed(() => count.value.create + count.value.reuse > 0 && issues.value.size === 0);
    // Volet IA : les variantes cochées à créer ; une réponse acceptée remplace nom, préparation, note et tags de chacune (même retouchés à la main).
    const aiItems = computed(() => S.variantsItems(rows));
    const aiApply = (patches) => {
      for (const { ref, patch } of patches) {
        const row = rows.find((v) => v.key === ref);
        if (row) { row.draft = fillDraft(row.draft, patch); row.ai = true; row.aiOffal = patch.touchesOffal; }
      }
    };
    const toggleTag = (row, t) => { const i = row.draft.tags.indexOf(t); if (i >= 0) row.draft.tags.splice(i, 1); else row.draft.tags.push(t); };
    return {
      aiItems, aiApply, toggleTag, tagList: S.config.value?.manualTags ?? [], analyze: S.aiReply,
      rows, issues, change, where, pills, summary, canApply, nameMax: S.config.value?.variants?.nameMax ?? 120, name: food(props.foodId)?.name ?? '', next: food(props.newFoodId)?.name ?? '',
      sheet: (id) => S.pushDialog('mealSheet', { mealId: id, dayIndex: null, portion: null, replaceWhere: null, planDay: null, slot: null }),
      apply: () => S.applyBulkSubstitution(props.foodId, rows),
    };
  },
  template: `
    <modal :title="'Substituer ' + name + ' partout'" wide @close="$emit('close')">
      <template v-if="rows.length">
        <p class="muted small">{{ name }} → {{ next }} : une variante par repas distinct, créée comme repas perso et mise à la place de chaque occurrence. Rien n'est enregistré avant « Appliquer ».</p>
        <div class="table-wrap"><table class="bulk-table">
          <caption class="sr-only">Variantes à créer pour remplacer {{ name }} par {{ next }}</caption>
          <thead><tr><th scope="col">Appliquer</th><th scope="col">Repas d'origine</th><th scope="col">Changement</th><th scope="col">Variante</th></tr></thead>
          <tbody>
            <tr v-for="v in rows" :key="v.key" :class="{ off: !v.checked }">
              <td class="b-on"><input type="checkbox" v-model="v.checked" :disabled="v.status === 'impossible'" :aria-label="'Créer la variante de ' + v.sourceName"></td>
              <td class="b-src"><button type="button" class="linklike" :title="'Ouvrir la fiche de ' + v.sourceName" @click="sheet(v.sourceMealId)">{{ v.sourceName }}</button><span class="muted small b-where">{{ where(v) }}</span></td>
              <td class="b-chg"><span v-for="c in change(v)" :key="c" class="b-line">{{ c }}</span></td>
              <td class="b-name">
                <input type="text" v-model="v.draft.name" :maxlength="nameMax" :disabled="!!v.reuseId || v.status === 'impossible'" :aria-label="'Nom de la variante de ' + v.sourceName" :aria-invalid="issues.has(v.key)">
                <p v-if="issues.has(v.key)" class="errors" role="alert">{{ issues.get(v.key) }}</p>
                <span class="badges"><span v-for="p in pills(v)" :key="p" class="badge" :class="p.startsWith('réutilisée') || p.startsWith('texte') ? 'info' : 'warn'">{{ p }}</span><button v-if="v.reuseId" type="button" class="linklike small" @click="sheet(v.reuseId)">Voir la fiche</button></span>
                <details v-if="!v.reuseId && v.status !== 'impossible'" class="b-more"><summary>Préparation, note et tags</summary>
                  <label>Préparation<textarea v-model="v.draft.prep" rows="3"></textarea></label>
                  <label>Note<textarea v-model="v.draft.notes" rows="3"></textarea></label>
                  <fieldset class="pills"><legend>Tags</legend>
                    <button v-for="t in tagList" :key="t" type="button" class="pill" :class="{ on: v.draft.tags.includes(t) }" :aria-pressed="v.draft.tags.includes(t)" @click="toggleTag(v, t)">{{ t }}</button>
                  </fieldset>
                </details>
              </td>
            </tr>
          </tbody>
        </table></div>
        <ai-reply-panel v-if="aiItems.length" :items="aiItems" :analyze="analyze" one="variante" many="variantes" @apply="aiApply" />
      </template>
      <p v-else class="empty" role="status">Aucun repas de la semaine ne contient plus cet aliment.</p>
      <template #footer>
        <span class="muted small b-sum" role="status">{{ summary }}</span>
        <button type="button" class="btn" @click="$emit('close')">Annuler</button>
        <button type="button" class="btn primary" :disabled="!canApply" @click="apply">Appliquer</button>
      </template>
    </modal>`,
};
