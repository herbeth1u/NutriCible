// src/components/planner/PlannerDay.js — carte d'un jour du planificateur : calories actives et cheat meal, avertissements, tableau des repas (remplacer, retirer, rétablir),
// ajustement du jour, réalignement, régénération et ajout à « Ma journée ». Reçoit un jour de `S.planView` (prop `d`) ; tout est dérivé, rien n'est stocké.
// Entrées : prop `d` (un élément de `planView.days`). Sorties : actions du store (calories actives, cheat meal, ajustement, retrait, remplacement, régénération, Ma journée).
// Les calories actives passent par ActiveKcalField : une frappe dans le champ n'est appliquée qu'après une courte pause (350 ms), pour ne pas régénérer le jour à chaque chiffre.
import { onBeforeUnmount } from '../../vue.js';
import * as C from '../../calc.js';
import * as S from '../../store.js';
import ActiveKcalField from '../common/ActiveKcalField.js';
import AdjustSlider from '../common/AdjustSlider.js';
import TweakMark from '../common/TweakMark.js';

const TYPING_PAUSE_MS = 350;

export default {
  components: { ActiveKcalField, AdjustSlider, TweakMark },
  props: { d: { type: Object, required: true } },
  setup() {
    const view = S.planView;
    const activity = S.config.value.activity;
    const adjust = S.config.value.planner.adjust;
    // Un jour a-t-il des ajustements qui changent ses portions ? 
    const adjusted = (d) => Math.abs(d.mult - 1) > 1e-9;
    // Calories actives d'un jour : appliquées après une pause dans la frappe (le dernier réglage l'emporte), tout de suite si le composant disparaît.
    let timer = null;
    let pending = null;
    const flushActive = () => { if (timer === null) return; clearTimeout(timer); timer = null; S.setPlanDayActive(...pending); };
    const setActive = (d, v) => { pending = [d.index, v]; clearTimeout(timer); timer = setTimeout(flushActive, TYPING_PAUSE_MS); };
    onBeforeUnmount(flushActive);
    // Calories actives qui suffiraient à consommer le cheat meal d'un jour en surplus (dépense inférieure à son bloc) ; null sinon.
    const consume = (d) => (d.cheat && d.surplus > 0 ? C.consumeActive(d.expenditure - d.active, d.fixedKcal) : null);
    const toMyDayDisabled = (d) => !d.items.some((it) => it.meal && !it.meal.incomplete);
    // Avertissements (règle non tenue, jaune) et informations (à savoir, bleu) d'un jour.
    // Les informations de bonus ne sont pas répétées : elles sont déjà les lignes « Bonus reçu » et « Bonus repris » du budget du jour.
    const BONUS_INFO = ['bonus', 'bonus-take'];
    const warnings = (label, level = 'warn') => view.value.warnings.filter((w) => w.day === label && w.level === level && !BONUS_INFO.includes(w.code));
    // Écart signé, arrondi à l'unité comme tout l'affichage : jamais « -0 » ni « +0 ».
    const sign = C.fmtSigned;
    const sheet = (d, it) => S.openMealSheet(it.id, null, { portion: it.factor, replaceWhere: { where: 'plan', day: d.index, mealId: it.id }, planDay: d.index, slot: it.slot });
    const toMyDay = (d) => {
      if (S.state.day.items.length && !window.confirm('Remplacer le contenu de « Ma journée » par ce jour du planning ?')) return;
      if (S.addPlanDayToMyDay(d.index)) S.toast(`${d.label} ajouté à Ma journée.`);
    };
    return {
      activity, consume, setActive, adjust, adjusted, toMyDayDisabled, warnings, sign, sheet, toMyDay,
      setDayAdjust: S.setPlanDayAdjust, realign: (d) => S.realignPlanDay(d.index),
      swapMeal: (d, i) => S.openDialog('mealSwap', { dayIndex: d.index, mealIndex: i }), removeMeal: (d, i) => S.removePlanMeal(d.index, i), restoreMeal: (d, j) => S.restorePlanMeal(d.index, j),
      dayResetLabel: (d) => `Remettre l'ajustement du ${d.label} à ×1`, n2: (v) => C.fmtNum(v, 2),
      regenerate: (d) => S.requestRegenerateDay(d.index),
      setCheat: (d, e) => S.setPlanDayCheat(d.index, e.target.checked),
      kcal: C.fmtKcal, g: C.fmtG, n: (v) => C.fmtNum(v, v % 1 ? 2 : 0),
    };
  },
  template: `
    <article class="card day plan-day" :aria-labelledby="'plan-h-' + d.index">
      <div class="card-top">
        <h3 class="card-title" :id="'plan-h-' + d.index">{{ d.label }}</h3>
        <label class="plan-cheat"><input type="checkbox" role="switch" :checked="d.cheat" :aria-label="'Cheat meal du ' + d.label" @change="setCheat(d, $event)"> Cheat meal</label>
      </div>
      <active-kcal-field class="plan-active" :model-value="d.active" :label="'Calories actives du ' + d.label.toLowerCase() + ' (kcal)'" :id-prefix="'plan-active-' + d.index" :max="activity.max" :step="activity.step" @update:model-value="setActive(d, $event)" />
      <ul v-if="warnings(d.label).length" class="plan-warn" role="status"><li v-for="w in warnings(d.label)" :key="w.code + w.text" class="notice warn">⚠ {{ w.text }}</li></ul>
      <ul v-if="warnings(d.label, 'info').length" class="plan-warn" role="status"><li v-for="w in warnings(d.label, 'info')" :key="w.code + w.text" class="notice info">ℹ {{ w.text }}</li></ul>
      <div class="table-wrap"><table class="daytable">
        <caption class="sr-only">Repas du {{ d.label }}</caption>
        <tbody>
          <tr v-for="(it, i) in d.items" :key="it.slot + it.id + '-' + i">
            <template v-if="it.meal">
              <th scope="row"><span class="plan-meal"><button type="button" class="linklike dayrow-name" :title="'Ouvrir la fiche de ' + it.meal.name" @click="sheet(d, it)">{{ it.meal.name }}</button> <span v-if="it.meal.batchParts" class="badge" role="img" :aria-label="'plat à manger en ' + it.meal.batchParts + ' fois'" :title="'Plat à manger en ' + it.meal.batchParts + ' fois'">× {{ it.meal.batchParts }} parts</span><tweak-mark v-if="it.tweaks" :meal="it.meal" :factor="it.factor" @open="sheet(d, it)" /></span></th>
              <td class="muted">{{ it.slot }}</td>
              <td>{{ kcal(it.meal.totals.kcal * it.factor) }} kcal</td>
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
      </table></div>
      <ul v-if="d.removedItems.length" class="plan-removed">
        <li v-for="(r, j) in d.removedItems" :key="r.slot + r.id + '-' + j">Retiré : <b>{{ r.meal ? r.meal.name : 'repas introuvable' }}</b> ({{ r.slot }}) · <button type="button" class="btn sm" :aria-label="'Rétablir ' + (r.meal ? r.meal.name : 'le repas introuvable')" @click="restoreMeal(d, j)">Rétablir</button></li>
      </ul>
      <p class="plan-meta">
        <template v-if="d.cheat">Cheat meal : bloc estimé, sans facteur de tirage ; il suit seulement les ajustements{{ adjusted(d) ? ' (×' + n2(d.mult) + ')' : '' }}. </template>
        <template v-if="d.items.some((it) => !it.meal?.cheat)">Portions <b>×{{ n(d.factor) }}</b><template v-if="adjusted(d)"> (tirage ×{{ n2(d.base) }} · ajustements ×{{ n2(d.mult) }})</template></template>
      </p>
      <ul v-if="d.budget !== null" class="plan-info" :aria-label="'Budget du ' + d.label.toLowerCase()">
        <li>Dépense : <b>{{ kcal(d.expenditure) }} kcal</b></li>
        <li>Demande : <b>{{ kcal(d.demand) }} kcal</b></li>
        <li v-if="d.surplus > 0">Surplus du cheat meal : <b>+{{ kcal(d.surplus) }} kcal</b></li>
        <li v-if="d.cut > 0">Coupe de remboursement : <b>−{{ kcal(d.cut) }} kcal</b></li>
        <li v-if="d.bonus > 0">Bonus reçu : <b>+{{ kcal(d.bonus) }} kcal</b></li>
        <li v-if="d.take > 0">Bonus repris : <b>−{{ kcal(d.take) }} kcal</b></li>
        <li>Budget : <b>{{ kcal(d.budget) }} kcal</b></li>
        <li>Écart : <b>{{ sign(d.delta) }} kcal</b></li>
        <li v-if="consume(d) !== null">Calories actives pour consommer le cheat meal : <b>{{ kcal(consume(d)) }} kcal</b></li>
      </ul>
      <div class="globalfactor plan-adjust">
        <div class="adjust-block"><span>Ajustement du jour <b>×{{ n2(d.adjust) }}</b></span>
          <adjust-slider :model-value="d.adjust" :min="adjust.day.min" :max="adjust.day.max" :step="adjust.step" :label="'Ajustement du ' + d.label" @update:model-value="setDayAdjust(d.index, $event)" />
        </div>
        <button type="button" class="btn sm" :disabled="d.adjust === 1" :aria-label="dayResetLabel(d)" @click="setDayAdjust(d.index, 1)">×1</button>
        <button type="button" class="btn sm" :disabled="d.budget === null" :aria-label="'Réaligner le ' + d.label + ' sur la cible'" title="Règle l'ajustement du jour pour que ses apports rejoignent la cible (utile après un retrait)" @click="realign(d)">Réaligner sur la cible</button>
      </div>
      <div class="actions">
        <button type="button" class="btn" :aria-label="'Regénérer le ' + d.label" @click="regenerate(d)">Regénérer ce jour</button>
        <button type="button" class="btn primary" :disabled="toMyDayDisabled(d)" :aria-label="'Ajouter le ' + d.label + ' à Ma journée'" @click="toMyDay(d)">Ajouter à Ma journée</button>
      </div>
    </article>`,
};
