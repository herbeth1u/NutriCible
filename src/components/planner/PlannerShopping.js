// src/components/planner/PlannerShopping.js — liste de courses de la semaine : aliments dédoublonnés, quantités cumulées, regroupés par type, avec copie.
// Entrées : `S.planView.shopping`. Sorties : `S.copyShoppingList` (bouton « Copier la liste »).
import * as C from '../../calc.js';
import * as S from '../../store.js';

export default {
  setup() {
    return { view: S.planView, copyList: S.copyShoppingList, fmtQty: C.fmtQty };
  },
  template: `
    <section class="card plan-shop" aria-labelledby="plan-shop-h">
      <div class="card-top">
        <h3 id="plan-shop-h" class="card-title">Liste de courses</h3>
        <button type="button" class="btn" :disabled="!view.shopping.groups.length" @click="copyList">Copier la liste</button>
      </div>
      <p class="muted small">Aliments dédoublonnés, quantités cumulées sur la semaine (portions de chaque jour comprises), regroupés par type. Les féculents et légumes qui se pЀsent cru ou cuit sont comptés crus.</p>
      <div v-for="grp in view.shopping.groups" :key="grp.type" class="shop-group">
        <h4>{{ grp.type }}</h4>
        <ul class="shoplist">
          <li v-for="e in grp.items" :key="e.id"><span class="q">{{ fmtQty(e.qty) }}&nbsp;{{ e.unit }}</span> {{ e.name }}<span v-if="e.state" class="muted"> ({{ e.state }})</span><span v-if="e.outOfSeason" class="muted"> (hors saison)</span></li>
        </ul>
      </div>
      <p v-if="!view.shopping.groups.length" class="empty">Aucun aliment à acheter.</p>
      <p v-if="view.shopping.cheat" class="muted small">Le cheat meal (composition libre) n'est pas compté sur la liste.</p>
    </section>`,
};
