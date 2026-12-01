// src/components/planner/PlannerDay.js — carte d'un jour du planificateur : calories actives et cheat meal, avertissements, tableau des repas (remplacer, retirer, rétablir),
// ajustement du jour, réalignement, régénération et ajout à « Ma journée ». Reçoit un jour de `S.planView` (prop `d`) ; tout est dérivé, rien n'est stocké.
// Entrées : prop `d` (un élément de `planView.days`). Sorties : actions du store (calories actives, cheat meal, ajustement, retrait, remplacement, régénération, Ma journée).
// Écran minimal du lot 3 (champ numérique et case à cocher) : le composant « Calories actives » définitif vient au lot suivant.
import { computed } from '../../vue.js';
import * as C from '../../calc.js';
import * as S from '../../store.js';
import TweakMark from '../common/TweakMark.js';

export default {
  components: { TweakMark },
  props: { d: { type: Object, required: true } },
  setup() {
    const view = S.planView;
    const activity = S.config.value.activity;
    const adjust = S.config.value.planner.adjust;
    // Un jour a-t-il des ajustements qui changent ses portions ? 
    const adjusted = (d) => Math.abs(d.mult - 1) > 1e-9;
    const toMyDayDisabled = (d) => !d.items.some((it) => it.meal && !it.meal.incomplete);
    // Avertissements (règle non tenue, jaune) et informations (à savoir, bleu) d'un jour.
    const warnings = (label, level = 'warn') => view.value.warnings.filter((w) => w.day === label && w.level === level);
    // Écart signé, arrondi à l'unité comme tout l'affichage : jamais « -0 » ni « +0 ».
    const sign = C.fmtSigned;
    const sheet = (d, it) => S.openMealSheet(it.id, null, { portion: d.factor, replaceWhere: { where: 'plan', day: d.index, mealId: it.id }, planDay: d.index, slot: it.slot });
    const toMyDay = (d) => {
      if (S.state.day.items.length && !window.confirm('Remplacer le contenu de « Ma journée » par ce jour du planning ?')) return;
      if (S.addPlanDayToMyDay(d.index)) S.toast(`${d.label} ajouté à Ma journée.`);
    };
    return {
      activity, adjust, adjusted, toMyDayDisabled, warnings, sign, sheet, toMyDay,
      setDayAdjust: S.setPlanDayAdjust, realign: (d) => S.realignPlanDay(d.index),
      swapMeal: (d, i) => S.openDialog('mealSwap', { dayIndex: d.index, mealIndex: i }), removeMeal: (d, i) => S.removePlanMeal(d.index, i), restoreMeal: (d, j) => S.restorePlanMeal(d.index, j),
      dayResetLabel: (d) => `Remettre l'ajustement du ${d.label} à ×1`, n2: (v) => C.fmtNum(v, 2),
      regenerate: (d) => S.regeneratePlanDay(d.index),
      setActive: (d, e) => S.setPlanDayActive(d.index, e.target.value === '' ? 0 : Number(e.target.value)), setCheat: (d, e) => S.setPlanDayCheat(d.index, e.target.checked),
      kcal: C.fmtKcal, g: C.fmtG, n: (v) => C.fmtNum(v, v % 1 ? 2 : 0),
    };
  },
  template: `
    <article class="card day plan-day" :aria-labelledby="'plan-h-' + d.index">
      <div class="card-top">
        <h3 class="card-title" :id="'plan-h-' + d.index">{{ d.label }}</h3>
        <label class="plan-type"><span class="sr-only">Calories actives du {{ d.label }} (kcal)</span>
          <input type="number" inputmode="numeric" min="0" :max="activity.max" :step="activity.step" :value="d.active" :aria-label="'Calories actives du ' + d.label + ' (kcal)'" @change="setActive(d, $event)"> kcal actives
        </label>
        <label class="plan-type"><input type="checkbox" :checked="d.cheat" :aria-label="'Cheat meal du ' + d.label" @change="setCheat(d, $event)"> Cheat meal</label>
      </div>
      <ul v-if="warnings(d.label).length" class="plan-warn" role="status"><li v-for="w in warnings(d.label)" :key="w.code + w.text" class="notice warn">⚠ {{ w.text }}</li></ul>
      <ul v-if="warnings(d.label, 'info').length" class="plan-warn" role="status"><li v-for="w in warnings(d.label, 'info')" :key="w.code + w.text" class="notice info">ℹ {{ w.text }}</li></ul>
      <table class="daytable">
        <caption class="sr-only">Repas du {{ d.label }}</caption>
        <tbody>
          <tr v-for="(it, i) in d.items" :key="it.slot + it.id + '-' + i">
            <template v-if="it.meal">
              <th scope="row"><span class="plan-meal"><button type="button" class="linklike dayrow-name" :title="'Ouvrir la fiche de ' + it.meal.name" @click="sheet(d, it)">{{ it.meal.name }}</button><tweak-mark v-if="it.tweaks" :meal="it.meal" :factor="d.factor" @open="sheet(d, it)" /></span></th>
              <td class="muted">{{ it.slot }}</td>
              <td>{{ kcal(it.meal.totals.kcal * d.factor) }} kcal</td>
              <td class="plan-x">
                <button type="button" class="icon" :aria-label="'Remplacer ce repas : ' + it.meal.name" title="Remplacer ce repas" @click="swapMeal(d, i)">⇄</button>
                <button type="button" class="icon" :aria-label="'Retirer ' + it.meal.name" title="Retirer ce repas" @click="removeMeal(d, i)">✕</button>
              </td>
            </template>
            <template v-else>
              <th scope="row">⚠ repas introuvable</th><td class="muted">{{ it.slot }}</td><td></td>
              <td class="plan-x">
                <button type="button" class="icon" :aria-label="'Remplacer ce repas : repas introuvable (' + it.slot + ')'" title="Remplacer ce repas" @click="swapMeal(d, i)">⇄</button>
                <button type="button" class="icon" :aria-label="'Retirer le repas introuvable (' + it.slot + ')'" title="Retirer ce repas" @click="removeMeal(d, i)">✕</button>
              </td>
            </template>
          </tr>
        </tbody>
        <tfoot>
          <tr><th scope="row">Total</th><td colspan="3"><b>{{ kcal(d.adjusted.kcal) }} kcal</b> · P {{ g(d.adjusted.protein) }} g · G {{ g(d.adjusted.carbs) }} g · L {{ g(d.adjusted.fat) }} g · F {{ g(d.adjusted.fiber) }} g</td></tr>
        </tfoot>
      </table>
      <ul v-if="d.removedItems.length" class="plan-removed">
        <li v-for="(r, j) in d.removedItems" :key="r.slot + r.id + '-' + j">Retiré : <b>{{ r.meal ? r.meal.name : 'repas introuvable' }}</b> ({{ r.slot }}) · <button type="button" class="btn sm" :aria-label="'Rétablir ' + (r.meal ? r.meal.name : 'le repas introuvable')" @click="restoreMeal(d, j)">Rétablir</button></li>
      </ul>
      <p class="plan-meta">
        <template v-if="d.cheat">Cheat meal : le bloc est estimé, sans facteur de portion. </template>
        <template v-if="d.scalable">Portions <b>×{{ n(d.factor) }}</b><template v-if="adjusted(d)"> (tirage ×{{ n2(d.base) }} · ajustements ×{{ n2(d.mult) }})</template></template>
        <template v-if="d.budget !== null"> · dépense <b>{{ kcal(d.expenditure) }} kcal</b><template v-if="d.surplus > 0"> · surplus du cheat meal <b>{{ kcal(d.surplus) }} kcal</b></template><template v-if="d.cut > 0"> · coupe <b>−{{ kcal(d.cut) }} kcal</b></template><template v-if="d.bonus > 0"> · bonus reçu <b>+{{ kcal(d.bonus) }} kcal</b></template><template v-if="d.take > 0"> · bonus repris <b>−{{ kcal(d.take) }} kcal</b></template> · budget <b>{{ kcal(d.budget) }} kcal</b> · écart <b>{{ sign(d.delta) }} kcal</b></template>
      </p>
      <div v-if="d.scalable" class="globalfactor plan-adjust">
        <label>Ajustement du jour <b>×{{ n2(d.adjust) }}</b>
          <input type="range" :min="adjust.day.min" :max="adjust.day.max" :step="adjust.step" :value="d.adjust" :aria-label="'Ajustement du ' + d.label" @input="setDayAdjust(d.index, $event.target.value)">
        </label>
        <button type="button" class="btn sm" :disabled="d.adjust === 1" :aria-label="dayResetLabel(d)" @click="setDayAdjust(d.index, 1)">×1</button>
        <button type="button" class="btn sm" :disabled="d.budget === null" :aria-label="'Réaligner le ' + d.label + ' sur la cible'" title="Règle l'ajustement du jour pour que ses apports rejoignent la cible (utile après un retrait)" @click="realign(d)">Réaligner sur la cible</button>
      </div>
      <div class="actions">
        <button type="button" class="btn" :aria-label="'Regénérer le ' + d.label" @click="regenerate(d)">Regénérer ce jour</button>
        <button type="button" class="btn primary" :disabled="toMyDayDisabled(d)" :aria-label="'Ajouter le ' + d.label + ' à Ma journée'" @click="toMyDay(d)">Ajouter à Ma journée</button>
      </div>
    </article>`,
};
