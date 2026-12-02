// src/components/planner/ShoppingUsageDialog.js — modale « Où est-il ? » : les repas de la semaine qui contiennent un aliment de la liste de courses.
// Entrées : prop `foodId` (aliment ou ingrédient interne) ; `S.usageOf` et `S.planView` (tout est dérivé : la modale suit un remplacement, un retrait ou « Annuler »).
// Sorties : « Substituer cet aliment partout » (`bulkChoose`, aliments seulement), ⇄ (`S.pushDialog('mealSwap', …)`, la boîte revient ici une fois fermée), ✕ (`S.removePlanMeal`, la modale reste ouverte), le nom du repas ouvre sa fiche.
import { computed } from '../../vue.js';
import * as C from '../../calc.js';
import * as S from '../../store.js';
import Modal from '../common/Modal.js';
import TweakMark from '../common/TweakMark.js';

export default {
  components: { Modal, TweakMark },
  props: { foodId: { type: String, required: true } },
  emits: ['close'],
  setup(props) {
    const rows = computed(() => S.usageOf(props.foodId));
    // L'entrée de la liste de courses (nom, unité) ; absente quand le dernier repas vient d'être retiré : on garde alors le nom lu dans les aliments.
    const entry = computed(() => S.planView.value?.shopping.groups.flatMap((g) => g.items).find((e) => e.id === props.foodId) ?? null);
    const food = computed(() => S.foodIdx.value.get(props.foodId) ?? S.internalIdx.value.get(props.foodId) ?? null);
    const name = computed(() => entry.value?.name ?? food.value?.name ?? props.foodId);
    const unit = computed(() => entry.value?.unit ?? C.unitOf(food.value));
    const qty = (v) => `${C.fmtQty(v)} ${unit.value}`;
    const total = computed(() => rows.value.reduce((n, r) => n + r.qty, 0));
    // Même texte que la ligne de la liste : « 5 repas · 612 g au total (cru) ».
    const summary = computed(() => `${rows.value.length} repas · ${qty(total.value)} au total${rows.value[0]?.state ? ` (${rows.value[0].state})` : ''}`);
    const where = (r) => `${r.meal.name}, ${r.dayLabel.toLowerCase()} ${r.slot.toLowerCase()}`;
    // La fiche s'ouvre comme depuis PlannerDay : portion du jour, repas retouché de ce jour, variante qui prend le créneau.
    const sheet = (r) => S.openMealSheet(r.mealId, null, { portion: S.planView.value.days[r.dayIndex].factor, replaceWhere: { where: 'plan', day: r.dayIndex, mealId: r.mealId }, planDay: r.dayIndex, slot: r.slot });
    // « Substituer cet aliment partout » : absent pour un ingrédient interne de recette, désactivé sans repas.
    const canBulk = computed(() => !!S.foodIdx.value.get(props.foodId) && !S.internalIdx.value.get(props.foodId));
    return {
      canBulk, bulk: () => S.pushDialog('bulkChoose', { foodId: props.foodId }),
      rows, name, summary, total, qty, where, sheet, factorOf: (r) => S.planView.value.days[r.dayIndex].factor, kcal: C.fmtKcal,
      swap: (r) => S.pushDialog('mealSwap', { dayIndex: r.dayIndex, mealIndex: r.mealIndex }),
      remove: (r) => S.removePlanMeal(r.dayIndex, r.mealIndex),
    };
  },
  template: `
    <modal :title="'Où est « ' + name + ' » cette semaine ?'" wide @close="$emit('close')">
      <template v-if="rows.length">
        <p class="muted usage-sum" role="status">{{ summary }}</p>
        <div class="table-wrap"><table class="usage-table">
          <caption class="sr-only">Repas de la semaine qui contiennent {{ name }}</caption>
          <thead><tr><th scope="col">Jour</th><th scope="col">Repas</th><th scope="col">Créneau</th><th scope="col">kcal</th><th scope="col">Quantité</th><th scope="col">Actions</th></tr></thead>
          <tbody>
            <tr v-for="r in rows" :key="r.dayIndex + '-' + r.mealIndex">
              <th scope="row" class="u-day">{{ r.dayLabel }}</th>
              <td class="u-name"><button type="button" class="linklike" :title="'Ouvrir la fiche de ' + r.meal.name" @click="sheet(r)">{{ r.meal.name }}</button><tweak-mark v-if="r.tweaked" :meal="r.meal" :factor="factorOf(r)" @open="sheet(r)" /></td>
              <td class="u-slot muted">{{ r.slot }}</td>
              <td class="u-kcal">{{ kcal(r.kcal) }} kcal</td>
              <td class="u-qty">{{ qty(r.qty) }}</td>
              <td class="u-act">
                <button type="button" class="icon" :aria-label="'Remplacer le repas ' + where(r)" title="Remplacer ce repas" @click="swap(r)">⇄</button>
                <button type="button" class="icon" :aria-label="'Retirer le repas ' + where(r)" title="Retirer ce repas" @click="remove(r)">✕</button>
              </td>
            </tr>
          </tbody>
          <tfoot><tr><th scope="row" colspan="4">Total</th><td colspan="2"><b>{{ qty(total) }}</b></td></tr></tfoot>
        </table></div>
      </template>
      <p v-else class="empty" role="status">Cet aliment n'est plus dans aucun repas de la semaine.</p>
      <template #footer>
        <button v-if="canBulk" type="button" class="btn" :disabled="!rows.length" @click="bulk"><span aria-hidden="true">⇄</span> Substituer cet aliment partout</button>
        <button type="button" class="btn" @click="$emit('close')">Fermer</button>
      </template>
    </modal>`,
};
