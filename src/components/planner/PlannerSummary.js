// src/components/planner/PlannerSummary.js — bilan de la semaine : totaux, moyenne par jour, légumineuses, apports contre dépense et solde hebdomadaire.
// Entrées : `S.planView` (semaine dérivée du planning). Sorties : aucune (affichage seul).
import * as C from '../../calc.js';
import * as S from '../../store.js';
import Bar from '../common/Bar.js';

const STATUS = { maintien: 'maintien du poids', surplus: 'surplus', déficit: 'déficit' };

export default {
  components: { Bar },
  setup() {
    return {
      view: S.planView, STATUS,
      // Écart signé, arrondi à l'unité comme tout l'affichage : jamais « -0 » ni « +0 ».
      sign: C.fmtSigned, kcal: C.fmtKcal, g: C.fmtG,
    };
  },
  template: `
    <section class="card plan-summary" aria-labelledby="plan-sum-h">
      <h3 id="plan-sum-h" class="card-title">Bilan de la semaine</h3>
      <p><b>{{ kcal(view.week.total.kcal) }} kcal</b> · P {{ g(view.week.total.protein) }} g · G {{ g(view.week.total.carbs) }} g · L {{ g(view.week.total.fat) }} g · F {{ g(view.week.total.fiber) }} g</p>
      <p class="muted">Par jour en moyenne : {{ kcal(view.week.average) }} kcal · P {{ g(view.week.total.protein / view.days.length) }} g · G {{ g(view.week.total.carbs / view.days.length) }} g · L {{ g(view.week.total.fat / view.days.length) }} g · F {{ g(view.week.total.fiber / view.days.length) }} g</p>
      <p>Légumineuses : <b>{{ view.week.legumes.count }} repas</b> (minimum {{ view.week.legumes.min }}).</p>
      <template v-if="view.week.expenditure !== null">
        <div class="bars"><bar label="Apports de la semaine" :value="view.week.total.kcal" :target="view.week.expenditure" unit="kcal" /></div>
        <p>Dépense de la semaine : {{ kcal(view.week.expenditure) }} kcal · <b>solde hebdomadaire {{ sign(view.week.balance) }} kcal</b> ({{ STATUS[view.week.status] }}).</p>
        <ul class="plan-info" aria-label="Surplus de la semaine" aria-live="polite">
          <li>Surplus planifié des cheat meals : <b>{{ kcal(view.week.surplus) }} kcal</b></li>
          <li>Remboursé par les coupes : <b>{{ kcal(view.week.repaid) }} kcal</b></li>
          <li class="unrepaid" :class="{ 'notice warn': view.week.unrepaid > 0 }">Non remboursé : <b>{{ kcal(view.week.unrepaid) }} kcal</b><template v-if="view.week.unrepaid > 0"> : les coupes ne suffisent pas, le surplus reste dans la semaine.</template></li>
        </ul>
      </template>
      <p v-else class="muted small">Sans profil, le bilan n'a pas de dépense à laquelle se comparer : renseigne « Mon profil ».</p>
    </section>`,
};
