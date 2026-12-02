// src/components/planner/BulkChooseDialog.js — « Remplacer <aliment> partout » : choix du nouvel aliment (SubstitutePanel, total cumulé de la liste de courses).
// Entrées : prop `foodId` (aliment de la liste de courses) ; `S.bulkTotal` (quantité), `S.bulkBadges` (pastilles « hors saison », « déjà dans N repas »).
// Sorties : choisir un aliment ouvre l'aperçu (`bulkPreview`, par-dessus) ; fermer ne change rien.
import { computed, watch } from '../../vue.js';
import * as S from '../../store.js';
import Modal from '../common/Modal.js';
import SubstitutePanel from '../substitution/SubstitutePanel.js';

export default {
  components: { Modal, SubstitutePanel },
  props: { foodId: { type: String, required: true } },
  emits: ['close'],
  setup(props, { emit }) {
    const food = computed(() => S.foodIdx.value.get(props.foodId) ?? null);
    const total = computed(() => S.bulkTotal(props.foodId));
    const badges = computed(() => S.bulkBadges(props.foodId));
    watch(total, (t) => { if (!(t > 0)) emit('close'); }); // le dernier repas a été retiré
    const pick = ({ foodId, basis }) => S.pushDialog('bulkPreview', { foodId: props.foodId, newFoodId: foodId, basis });
    return { food, total, badges, pick };
  },
  template: `
    <modal :title="'Remplacer ' + (food ? food.name : '') + ' partout'" @close="$emit('close')">
      <template v-if="food && total > 0">
        <p class="muted small">Choisis le nouvel aliment : un aperçu des repas concernés s'ouvre ensuite, rien ne change avant « Appliquer ». La quantité est celle de toute la semaine.</p>
        <substitute-panel :food-id="foodId" :qty="total" :badges="badges" @pick="pick" />
      </template>
      <template #footer><button type="button" class="btn" @click="$emit('close')">Annuler</button></template>
    </modal>`,
};
