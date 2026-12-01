// src/components/targets/TargetsBalance.js — bilan de la semaine type : calories actives (champ, curseur, raccourcis) et cheat meal (case) de chaque jour,
// puis, avec un profil complet, dépense, demande, coupe, bonus et budget ; surplus de la semaine, part remboursée et part non remboursée (en alerte si elle est > 0).
// Entrées : S.week, S.weekPlan (enveloppe de balanceWeek), S.activityShortcuts. Sorties : actions du store (setWeekDay, resetWeek). Aucun calcul ici.
import * as C from '../../calc.js';
import * as S from '../../store.js';
import ActiveKcalField from '../common/ActiveKcalField.js';

export default {
  components: { ActiveKcalField },
  setup() {
    const cfg = S.config;
    // Calories actives qui suffiraient à consommer le cheat meal d'un jour en surplus (dépense < kcal du cheat meal) ; null sinon.
    const consume = (r) => (r.cheat && r.surplus > 0 ? C.consumeActive(r.expenditure - r.active, cfg.value.cheat.kcal) : null);
    // Bonus d'un jour : reçu en +, repris en − (les deux quand une grosse sortie suit une autre grosse sortie) ; « 0 » sans bonus.
    const bonusText = (r) => [r.bonus > 0 && '+' + C.fmtKcal(r.bonus), r.take > 0 && '−' + C.fmtKcal(r.take)].filter(Boolean).join(' ') || '0';
    return {
      cfg, week: S.week, plan: S.weekPlan, custom: S.weekCustom, resetWeek: S.resetWeek, shortcuts: S.activityShortcuts, consume, bonusText,
      setActive: (i, v) => S.setWeekDay(i, { active: v }), setCheat: (i, e) => S.setWeekDay(i, { cheat: e.target.checked }),
      cut: (r) => (r.cut > 0 ? '−' + C.fmtKcal(r.cut) : '0'), kcal: C.fmtKcal,
    };
  },
  template: `
    <div class="week-balance">
      <h3 id="t-balance">Bilan de la semaine type</h3>
      <p class="muted small">Règle les calories actives (total du récapitulatif Garmin, marche comprise) et le cheat meal de chaque jour : le choix est enregistré tout de suite et le budget se recalcule. Le Planificateur utilise cette semaine pour « Semaine type » et pour les nouvelles semaines ; une semaine déjà générée ne change pas.</p>
      <p v-if="custom" class="week-custom"><span class="badge perso">personnalisée</span> <button type="button" class="btn" @click="resetWeek">Rétablir la semaine type d'origine</button></p>
      <div class="table-wrap">
        <table class="targets" aria-labelledby="t-balance">
          <thead><tr><th scope="col">Jour</th><th scope="col">Calories actives (kcal)</th><th scope="col">Cheat meal</th>
            <template v-if="plan"><th scope="col">Dépense</th><th scope="col">Demande</th><th scope="col">Coupe</th><th scope="col">Bonus (reçu +, repris −)</th><th scope="col">Budget</th></template></tr></thead>
          <tbody>
            <tr v-for="(w, i) in week" :key="w.label"><th scope="row">{{ w.label }}</th>
              <td><active-kcal-field compact :model-value="w.active" :label="'Calories actives du ' + w.label.toLowerCase() + ' (kcal)'" :id-prefix="'week-active-' + i" :shortcuts="shortcuts" :max="cfg.activity.max" :step="cfg.activity.step" @update:model-value="setActive(i, $event)" /></td>
              <td><label><input type="checkbox" :checked="w.cheat" :aria-label="'Cheat meal du ' + w.label.toLowerCase()" @change="setCheat(i, $event)"> <span class="sr-only">Cheat meal</span></label></td>
              <template v-if="plan">
                <td>{{ kcal(plan.rows[i].expenditure) }}</td><td>{{ kcal(plan.rows[i].demand) }}</td><td>{{ cut(plan.rows[i]) }}</td><td>{{ bonusText(plan.rows[i]) }}</td><td><b>{{ kcal(plan.rows[i].budget) }}</b></td>
              </template>
            </tr>
          </tbody>
          <tfoot v-if="plan"><tr><th scope="row" colspan="3">Semaine</th><td><b>{{ kcal(plan.week.expenditureTotal) }}</b></td><td colspan="3"></td><td><b>{{ kcal(plan.week.budgetTotal) }}</b></td></tr></tfoot>
        </table>
      </div>
      <div v-if="plan" aria-live="polite">
        <template v-for="(w, i) in week" :key="'c' + w.label">
          <p v-if="consume(plan.rows[i]) !== null" class="muted small">{{ w.label }} : il faut {{ kcal(consume(plan.rows[i])) }} kcal actives pour consommer le cheat meal (dépense du jour d'au moins {{ kcal(cfg.cheat.kcal) }} kcal).</p>
        </template>
        <p class="notice">Surplus du cheat meal sur la semaine : <b>{{ kcal(plan.week.surplus) }} kcal</b> · remboursé : <b>{{ kcal(plan.week.repaid) }} kcal</b> · non remboursé : <b>{{ kcal(plan.week.unrepaid) }} kcal</b>.</p>
        <p v-if="plan.week.unrepaid > 0" class="notice warn">⚠ {{ kcal(plan.week.unrepaid) }} kcal du surplus ne peuvent pas être remboursés : les coupes sont plafonnées à {{ Math.round(cfg.balance.cutCap * 100) }} % de la dépense hors entraînement par jour et ne portent que sur les jours sans cheat meal. Moins de cheat meals ou plus de calories actives les réduisent.</p>
        <p class="muted small">Somme des budgets ({{ kcal(plan.week.budgetTotal) }} kcal) = somme des dépenses ({{ kcal(plan.week.expenditureTotal) }} kcal) + surplus non remboursé ({{ kcal(plan.week.unrepaid) }} kcal).</p>
      </div>
    </div>`,
};
