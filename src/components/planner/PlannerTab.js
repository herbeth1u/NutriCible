// src/components/planner/PlannerTab.js — planificateur de semaine : en-tête (mois, génération, annulation), curseur de la semaine, avertissements de la semaine,
// puis un jour par carte (PlannerDay), le bilan (PlannerSummary) et la liste de courses (PlannerShopping). Le moteur est dans src/planner.js.
// Tout ce qui est affiché est dérivé du planning (rien n'est stocké).
import { computed } from '../../vue.js';
import * as C from '../../calc.js';
import * as S from '../../store.js';
import { MONTH_NAMES } from '../../season.js';
import PlannerDay from './PlannerDay.js';
import PlannerSummary from './PlannerSummary.js';
import PlannerShopping from './PlannerShopping.js';

const MONTH_OPTIONS = MONTH_NAMES.map((n, i) => ({ value: i + 1, label: n[0].toUpperCase() + n.slice(1) }));

export default {
  components: { PlannerDay, PlannerSummary, PlannerShopping },
  setup() {
    const view = S.planView;
    const minLegume = S.config.value.planner.rules.minLegumeMeals;
    const maxSalmon = S.config.value.planner.rules.maxSalmonMeals;
    const { maxPerMeal, minDistinctShare } = S.config.value.planner.variety;
    const distinctPct = Math.round(minDistinctShare * 100);
    const adjust = S.config.value.planner.adjust;
    const hasCheat = computed(() => !!view.value?.days.some((d) => d.cheat));
    const sameAsTemplate = computed(() => !S.state.plan || S.state.plan.days.every((d, i) => d.active === S.plannerCtx.value.week[i]?.active && d.cheat === S.plannerCtx.value.week[i]?.cheat));
    // Avertissements (règle non tenue, jaune) et informations (à savoir, bleu) de la semaine (`label` null).
    const warnings = (label, level = 'warn') => view.value.warnings.filter((w) => w.day === label && w.level === level);
    return {
      state: S.state, view, minLegume, maxSalmon, maxPerMeal, distinctPct, adjust, hasCheat, sameAsTemplate, warnings, status: S.profileStatus,
      setAdjust: S.setPlanAdjust,
      n2: (v) => C.fmtNum(v, 2), pct: (v) => C.fmtSigned((v - 1) * 100),
      monthOptions: MONTH_OPTIONS, monthName: (m) => MONTH_NAMES[m - 1], clockMonth: S.clockMonth, monthNote: S.planMonthNote,
      setMonth: (v) => S.setMonth(v === '' ? null : Number(v)),
      generate: () => S.generatePlan(), reset: () => S.generatePlan({ reset: true }), undo: () => { if (S.undoPlan()) S.toast('Dernière modification annulée.'); },
      profile: () => S.openDialog('profile'), history: () => S.openDialog('history', { focus: 'plan' }), hasHistory: () => S.historyAvailable().reason !== 'unsupported',
    };
  },
  template: `
    <section aria-labelledby="t-planner">
      <h2 id="t-planner">Planificateur de semaine</h2>
      <p class="muted">Une semaine de repas tirés au sort parmi le recueil, selon les calories actives et le cheat meal de chaque jour (la semaine type se règle dans l'onglet Cibles et hypothèses). Le budget de chaque jour vient de ta dépense : le surplus d'un cheat meal est remboursé par des coupes égales sur les jours sans cheat meal, et le jour qui précède une grosse sortie reçoit un bonus facultatif repris sur la sortie ; un facteur de portion ramène chaque jour à son budget. Le mois choisi (« Automatique » : le mois en cours) ne retient que des repas de saison pour la semaine générée. Règles tenues : légumineuses au moins {{ minLegume }} fois dans la semaine, saumon au plus {{ maxSalmon }} fois, abats une fois au plus ; un repas peut revenir jusqu'à {{ maxPerMeal }} fois dans la semaine (jamais deux fois le même jour), avec au moins {{ distinctPct }} % de repas distincts. Les curseurs d'ajustement (semaine, jour) multiplient les portions calculées ; le Planificateur peut ajuster de quelques dizaines de grammes la quantité de quelques aliments pour mieux approcher vos cibles ; une pastille bleue signale un ajustement léger, une pastille jaune un ajustement important ; ⇄ remplace un repas par un autre repas proche (les portions du jour sont recalculées) ; ✕ retire un repas sans recalculer les autres portions : le total du jour baisse, et « Rétablir » le remet.</p>
      <p v-if="!status.complete" class="notice">Renseigne <button type="button" class="linklike" @click="profile">Mon profil</button> pour obtenir les budgets et les facteurs de portion (il manque : {{ status.missing.join(', ') }}). Sans profil, les repas sont tirés d'après les calories actives de chaque jour, avec des portions ×1 et sans écart à la cible.</p>

      <div class="plan-actions">
        <label class="plan-type">Mois
          <select :value="state.ui.month ?? ''" @change="setMonth($event.target.value)">
            <option value="">Automatique ({{ monthName(clockMonth) }})</option>
            <option v-for="o in monthOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
        </label>
        <button type="button" class="btn primary" @click="generate">Générer une nouvelle semaine</button>
        <button type="button" class="btn" :disabled="!state.planUndo" :title="state.planUndo ? 'Annuler : ' + state.planUndo.label : 'Rien à annuler'" @click="undo">Annuler</button>
        <button v-if="hasHistory()" type="button" class="btn" title="Retrouver une semaine d'une version précédente de tes données" @click="history">Historique</button>
        <button v-if="state.plan" type="button" class="btn" :disabled="sameAsTemplate" title="Remet les calories actives et les cheat meals de la semaine type et tire de nouveaux repas" @click="reset">Semaine type</button>
      </div>

      <p v-if="monthNote" class="muted small">{{ monthNote }}</p>

      <div v-if="view" class="globalfactor plan-adjust">
        <label>Ajustement de la semaine <b>×{{ n2(state.plan.adjust) }} ({{ pct(state.plan.adjust) }}&nbsp;%)</b>
          <input type="range" :min="adjust.week.min" :max="adjust.week.max" :step="adjust.step" :value="state.plan.adjust" @input="setAdjust($event.target.value)" aria-describedby="plan-adj-help">
        </label>
        <button type="button" class="btn sm" :disabled="state.plan.adjust === 1" aria-label="Remettre l'ajustement de la semaine à ×1" @click="setAdjust(1)">×1</button>
        <small id="plan-adj-help" class="muted">Multiplie les portions calculées de tous les jours. <template v-if="hasCheat">Un jour de cheat meal n'ajuste que les repas ajoutés au bloc. </template>Le résultat réel se lit dans le bilan de la semaine (solde hebdomadaire, maintien, surplus ou déficit).</small>
      </div>

      <p v-if="!sameAsTemplate" class="muted small">Cette semaine ne suit pas ta semaine type : « Semaine type » la rétablit.</p>

      <p v-if="!view" class="empty">Aucune semaine pour l'instant : « Générer une nouvelle semaine » tire les repas de chaque jour. Le planning est enregistré dans ce navigateur, et synchronisé entre tes appareils si la synchronisation est configurée.</p>

      <template v-else>
        <div v-if="warnings(null).length" class="notice warn" role="status" aria-live="polite">
          <b>À noter pour la semaine</b>
          <ul class="plan-warn"><li v-for="w in warnings(null)" :key="w.code + w.text">⚠ {{ w.text }}</li></ul>
        </div>
        <div v-if="warnings(null, 'info').length" class="notice info" role="status" aria-live="polite">
          <b>Information</b>
          <ul class="plan-warn"><li v-for="w in warnings(null, 'info')" :key="w.code + w.text">ℹ {{ w.text }}</li></ul>
        </div>

        <planner-day v-for="d in view.days" :key="d.index" :d="d" />

        <planner-summary />

        <planner-shopping />
      </template>
    </section>`,
};
