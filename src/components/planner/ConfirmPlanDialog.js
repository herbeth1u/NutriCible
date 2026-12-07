// src/components/planner/ConfirmPlanDialog.js — boîte « Remplacer la semaine ? » : demande confirmation avant d'écraser un planning existant (génération, semaine type, régénération d'un jour).
// Entrées : props `action` ('generate', 'reset' ou 'day') et `index` (le jour, pour 'day') ; textes de confirm-labels.js ; `S.state.sync.repo` pour la ligne sur l'historique.
// Sorties : « confirmer » → `S.confirmPlanAction` puis fermeture ; Échap, clic hors de la boîte, ✕ et le bouton sûr gardent le planning. Le focus initial est sur le bouton sûr.
import { nextTick, onMounted, ref } from '../../vue.js';
import * as S from '../../store.js';
import Modal from '../common/Modal.js';
import { confirmTexts, syncNote } from './confirm-labels.js';

export default {
  components: { Modal },
  props: { action: { type: String, required: true }, index: Number },
  emits: ['close'],
  setup(props, { emit }) {
    const safeBtn = ref(null);
    const texts = confirmTexts(props.action, S.state.plan?.days[props.index]?.label); // le libellé est lu à l'ouverture : le titre ne bouge plus ensuite
    // La boîte (Modal) prend le focus à son montage ; le focus passe ensuite au choix sûr, comme dans SyncDialog.
    onMounted(() => nextTick(() => safeBtn.value?.focus()));
    const confirm = () => { S.confirmPlanAction(props.action, props.index); emit('close'); };
    return { safeBtn, texts, note: () => syncNote(S.state.sync.repo), confirm };
  },
  template: `
    <modal :title="texts.title" @close="$emit('close')">
      <p>{{ texts.body }}</p>
      <p class="muted small">{{ note() }}</p>
      <template #footer>
        <button type="button" class="btn" ref="safeBtn" @click="$emit('close')">{{ texts.safe }}</button>
        <button type="button" class="btn danger" @click="confirm">{{ texts.danger }}</button>
      </template>
    </modal>`,
};
