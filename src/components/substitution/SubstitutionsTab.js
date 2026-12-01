// src/components/substitution/SubstitutionsTab.js — substitutions et ajustements :
// équivalences d'aliments à kcal constantes, et lecture des calories actives Garmin pour caler les repas.
import { computed, reactive } from '../../vue.js';
import * as C from '../../calc.js';
import * as S from '../../store.js';
import { readActive } from '../../day.js';
import SubstitutePanel from './SubstitutePanel.js';

export default {
  components: { SubstitutePanel },
  setup() {
    const sub = reactive({ id: '', qty: 100 });
    const sorted = computed(() => [...S.foods.value].sort((a, b) => a.name.localeCompare(b.name, 'fr')));
    const base = computed(() => S.foodIdx.value.get(sub.id) ?? null);
    // Le calculateur n'enregistre rien : le classement est celui de SubstitutePanel (src/substitute.js).
    const openFood = (id) => {
      const f = S.foodIdx.value.get(id);
      if (!f) return;
      Object.assign(S.state.ui.foodFilters, { q: f.name, types: [], seasons: [], origins: [], usage: '' });
      S.setTab('foods');
    };

    const act = reactive({ kcal: null });
    // Calories actives saisies : entier borné à 0 … activity.max (vide ou négatif : aucune lecture) ; dépense du jour = repos + calories actives, cibles sans équilibrage de semaine.
    const active = computed(() => (act.kcal === null || act.kcal === '' || !(+act.kcal >= 0) ? null : readActive(+act.kcal, S.config.value.activity.max)));
    const today = computed(() => {
      if (active.value === null || !S.profile.value) return null;
      return C.dayTarget({ active: active.value, cheat: false }, S.profile.value, S.config.value);
    });
    return { sub, sorted, base, openFood, act, active, today, status: S.profileStatus, cfg: S.config, kcal: C.fmtKcal, g: C.fmtG, q: C.fmtQty, p: C.fmtPer100, n: C.fmtNum, profile: () => S.openDialog('profile') };
  },
  template: `
    <section aria-labelledby="t-subs">
      <h2 id="t-subs">Substitutions et ajustements</h2>

      <h3>Échanger un aliment</h3>
      <p class="muted">Calculateur : pour garder la même quantité de kcal, de protéines ou de glucides, remplace l'aliment par un autre du même type en ajustant la quantité. Les aliments proposés ont la répartition protéines / glucides / lipides la plus proche ; une recherche libre couvre tous les types. Pour substituer un aliment dans un repas, utilise le bouton ⇄ d'une ligne d'ingrédient (fiche du repas, « Ma journée ») : il prépare une variante à enregistrer.</p>
      <div class="box form">
        <div class="grid2">
          <label>Aliment à remplacer <select v-model="sub.id"><option value="">Choisir…</option><option v-for="f in sorted" :key="f.id" :value="f.id">{{ f.name }}</option></select></label>
          <label>Quantité ({{ base ? (base.unit) : 'g' }}, état de référence) <input type="number" min="1" step="any" v-model="sub.qty"></label>
        </div>
        <p v-if="base" class="muted small">{{ base.name }} : {{ p(base.per100.kcal) }} kcal pour 100 {{ base.unit }}<template v-if="base.convertible"> ({{ base.state }})</template>.</p>
        <substitute-panel v-if="base && +sub.qty > 0" :key="base.id" mode="calc" :food-id="base.id" :qty="+sub.qty" @open-food="openFood" />
      </div>

      <h3>Ajuster les quantités à la dépense réelle du jour</h3>
      <ul>
        <li>Les repas du recueil sont dimensionnés pour un adulte actif moyen : ajuste les portions avec les boutons ×0,75, ×1, ×1,25 (ou une valeur libre) dans « Ma journée », ou avec le curseur de portions de « Ma journée ».</li>
        <li>Plus la dépense du jour est haute, plus tu augmentes les <b>glucides</b> (féculents, fruits, aliments de sport) ; les protéines restent à {{ cfg.calc.protein.minPerKg }}–{{ cfg.calc.protein.maxPerKg }} g/kg et varient peu.</li>
        <li>Si tu as souvent faim, privilégie le volume (légumes, légumineuses, fibres, fromage blanc) avant d'augmenter les matières grasses ; garde de l'énergie suffisante pour soutenir l'entraînement.</li>
        <li>Les aliments pesés crus ou cuits : utilise le switch Cru / Cuit d'une ligne d'ingrédient, les kcal et les macros ne changent pas.</li>
      </ul>

      <h3>Lire mes calories actives Garmin</h3>
      <p class="muted">Saisis le <b>total actif du jour</b> de ta montre (marche comprise) : l'application en déduit la dépense du jour et les cibles de macros correspondantes, sans équilibrage de la semaine.</p>
      <div class="box form">
        <label>Calories actives du jour (kcal) <input type="number" min="0" :max="cfg.activity.max" :step="cfg.activity.step" v-model="act.kcal"></label>
        <template v-if="active !== null && today">
          <p aria-live="polite">Dépense du jour : <b>{{ kcal(today.expenditure) }} kcal</b> (hors entraînement {{ kcal(today.rest) }} + calories actives {{ kcal(today.active) }}).</p>
          <p>Cibles de macros : protéines <b>{{ g(today.protein.min) }}–{{ g(today.protein.max) }} g</b>, glucides <b>{{ g(today.carbs) }} g</b>, lipides <b>{{ g(today.fat) }} g</b>, fibres <b>{{ g(today.fiber) }} g</b>.</p>
        </template>
        <p v-else-if="active !== null && !status.complete" class="muted small">Renseigne <button type="button" class="linklike" @click="profile">Mon profil</button> pour obtenir la dépense et les cibles du jour.</p>
      </div>
    </section>`,
};
