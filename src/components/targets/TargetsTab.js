// src/components/targets/TargetsTab.js — « Cibles et hypothèses » : formules et coefficients génériques (config.json),
// cibles par jour de la semaine type (calories actives et cheat meal saisis ; calculées depuis Mon profil), règles de densité et de tags, budget de la semaine.
// Écran minimal du lot 3 (champ numérique et case à cocher) : le composant « Calories actives » définitif vient au lot suivant.
import { computed } from '../../vue.js';
import * as C from '../../calc.js';
import * as S from '../../store.js';

export default {
  setup() {
    const cfg = S.config;
    const range = computed(() => {
      const p = S.state.user.profile; // lu dans le computed : le profil est remplacé à chaque enregistrement
      return p.weightMinKg && p.weightMaxKg && p.weightKg ? { min: p.weightMinKg, max: p.weightMaxKg, ok: p.weightKg >= p.weightMinKg && p.weightKg <= p.weightMaxKg } : null;
    });
    const setActive = (i, e) => S.setWeekDay(i, { active: e.target.value === '' ? 0 : Number(e.target.value) });
    const setCheat = (i, e) => S.setWeekDay(i, { cheat: e.target.checked });
    // Calories actives qui « consomment » le cheat meal d'un jour dont la dépense est inférieure à celui-ci (0 : le repos suffit).
    const consume = (r) => (r.cheat && r.expenditure < cfg.value.cheat.kcal ? C.consumeActive(r.expenditure - r.active, cfg.value.cheat.kcal) : null);
    return {
      cfg, week: S.week, plan: S.weekPlan, targets: S.weekTargets, custom: S.weekCustom, resetWeek: S.resetWeek, status: S.profileStatus, range, setActive, setCheat, consume,
      sgn: C.fmtSigned, profile: () => S.openDialog('profile'), kcal: C.fmtKcal, g: C.fmtG, n: C.fmtNum,
    };
  },
  template: `
    <section aria-labelledby="t-targets">
      <h2 id="t-targets">Cibles et hypothèses</h2>
      <p v-if="!status.complete" class="notice">Les cibles se calculent à partir de <button type="button" class="linklike" @click="profile">Mon profil</button> (il manque : {{ status.missing.join(', ') }}). Les formules et coefficients génériques sont affichés ci-dessous.</p>
      <p v-else-if="range" class="notice" :class="{ warn: !range.ok }">Fourchette de poids cible : {{ n(range.min, 1) }}–{{ n(range.max, 1) }} kg : {{ range.ok ? 'poids actuel dans la fourchette.' : 'poids actuel hors de la fourchette.' }}</p>

      <h3>Méthode</h3>
      <ol class="method">
        <li><b>Métabolisme de base</b> : Mifflin-St Jeor, {{ cfg.calc.mifflin.perKg }} × poids (kg) + {{ cfg.calc.mifflin.perCm }} × taille (cm) − {{ -cfg.calc.mifflin.perYear }} × âge, puis + {{ cfg.calc.mifflin.male }} (homme) ou − {{ -cfg.calc.mifflin.female }} (femme).</li>
        <li><b>Dépense hors entraînement</b> : métabolisme de base × {{ cfg.calc.activityFactor }} par défaut, ou la valeur « au repos » de ta montre Garmin si tu la saisis (dans ce cas, aucun facteur d'activité n'est ajouté).</li>
        <li><b>Calories actives</b> : le total actif du récapitulatif Garmin du jour, marche comprise (ne saisis pas les calories totales d'une activité : elles contiennent déjà le repos). <b>Dépense du jour</b> = dépense hors entraînement + calories actives.</li>
        <li><b>Cheat meal</b> : un repas de {{ n(cfg.cheat.kcal) }} kcal ; la demande du jour est alors le plus grand de {{ n(cfg.cheat.kcal) }} kcal et de la dépense. Le surplus de la semaine est remboursé par des coupes égales sur les jours sans cheat meal (au plus {{ n(cfg.balance.cutCap * 100) }} % de la dépense hors entraînement par jour) ; la veille d'une grosse sortie ({{ n(cfg.balance.eveBonus.fromActive) }} kcal actives ou plus) reçoit un bonus facultatif de {{ n(cfg.balance.eveBonus.rate * 100) }} % des calories actives (au plus {{ n(cfg.balance.eveBonus.maxKcal) }} kcal), repris sur le jour de la sortie.</li>
        <li><b>Cible du jour</b> = son budget. <b>Protéines</b> : {{ cfg.calc.protein.minPerKg }} à {{ cfg.calc.protein.maxPerKg }} g/kg. <b>Lipides</b> : de {{ n(cfg.calc.fatPerKg.rest, 1) }} g/kg à 0 kcal actives à {{ n(cfg.calc.fatPerKg.active, 1) }} g/kg dès {{ n(cfg.calc.fatPerKg.fullAt) }} kcal actives. <b>Glucides</b> : le reste des kcal. <b>Fibres</b> : {{ cfg.calc.fiberPer1000kcal }} g pour 1 000 kcal.</li>
        <li>Objectif : <b>maintien du poids</b> : la somme des budgets de la semaine est égale à la somme des dépenses, plus le surplus que les coupes ne peuvent pas rembourser (affiché ci-dessous, jamais caché).</li>
      </ol>

      <h3>Cibles par jour de la semaine type</h3>
      <p class="muted small">Règle les calories actives et le cheat meal de chaque jour : le choix est enregistré tout de suite et le budget se recalcule. Le Planificateur utilisera cette semaine pour « Semaine type » et pour les nouvelles semaines ; une semaine déjà générée ne change pas.</p>
      <p v-if="custom" class="week-custom"><span class="badge perso">personnalisée</span> <button type="button" class="btn" @click="resetWeek">Rétablir la semaine type d'origine</button></p>
      <div class="table-wrap">
        <table class="targets">
          <thead><tr><th scope="col">Jour</th><th scope="col">Calories actives (kcal)</th><th scope="col">Cheat meal</th>
            <template v-if="plan"><th scope="col">Dépense</th><th scope="col">Demande</th><th scope="col">Coupe</th><th scope="col">Bonus</th><th scope="col">Budget</th><th scope="col">Protéines g</th><th scope="col">Glucides g (g/kg)</th><th scope="col">Lipides g</th><th scope="col">Fibres g</th></template></tr></thead>
          <tbody>
            <tr v-for="(w, i) in week" :key="w.label"><th scope="row">{{ w.label }}</th>
              <td><label class="week-select"><span class="sr-only">Calories actives du {{ w.label.toLowerCase() }}</span>
                <input type="number" inputmode="numeric" min="0" :max="cfg.activity.max" :step="cfg.activity.step" :value="w.active" :aria-label="'Calories actives du ' + w.label.toLowerCase() + ' (kcal)'" @change="setActive(i, $event)"></label></td>
              <td><label><input type="checkbox" :checked="w.cheat" :aria-label="'Cheat meal du ' + w.label.toLowerCase()" @change="setCheat(i, $event)"> <span class="sr-only">Cheat meal</span></label></td>
              <template v-if="plan">
                <td>{{ kcal(plan.rows[i].expenditure) }}</td><td>{{ kcal(plan.rows[i].demand) }}</td><td>{{ plan.rows[i].cut ? '−' + kcal(plan.rows[i].cut) : '0' }}</td>
                <td>{{ plan.rows[i].bonus ? '+' + kcal(plan.rows[i].bonus) : plan.rows[i].take ? '−' + kcal(plan.rows[i].take) : '0' }}</td><td><b>{{ kcal(plan.rows[i].budget) }}</b></td>
                <td>{{ g(targets[i].protein.min) }}–{{ g(targets[i].protein.max) }}</td><td>{{ g(targets[i].carbs) }} ({{ n(targets[i].carbsPerKg, 1) }})</td><td>{{ g(targets[i].fat) }}</td><td>{{ g(targets[i].fiber) }}</td>
              </template>
            </tr>
          </tbody>
          <tfoot v-if="plan"><tr><th scope="row" colspan="3">Semaine</th><td><b>{{ kcal(plan.week.expenditureTotal) }}</b></td><td></td><td></td><td></td><td><b>{{ kcal(plan.week.budgetTotal) }}</b></td><td colspan="4"></td></tr></tfoot>
        </table>
      </div>
      <template v-if="plan">
        <p v-for="(w, i) in week" :key="'c' + w.label" v-show="consume(plan.rows[i]) !== null" class="muted small">{{ w.label }} : avec {{ kcal(consume(plan.rows[i])) }} kcal actives, la dépense du jour suffirait à consommer le cheat meal.</p>
        <p class="notice" :class="{ warn: plan.week.unrepaid > 0 }" aria-live="polite">
          Surplus du cheat meal : <b>{{ kcal(plan.week.surplus) }} kcal</b> · remboursé : <b>{{ kcal(plan.week.repaid) }} kcal</b> · non remboursé : <b>{{ kcal(plan.week.unrepaid) }} kcal</b>.
          La somme des budgets ({{ kcal(plan.week.budgetTotal) }} kcal) est égale à la somme des dépenses ({{ kcal(plan.week.expenditureTotal) }} kcal) plus le surplus non remboursé.
        </p>
      </template>

      <h3>Règles automatiques</h3>
      <div class="grid2">
        <div class="box"><h4>Densité (kcal du repas, par catégorie)</h4>
          <table class="mini"><thead><tr><th scope="col">Catégorie</th><th scope="col">🟢 Léger</th><th scope="col">🟡 Modéré</th><th scope="col">🔴 Dense</th></tr></thead>
            <tbody><tr v-for="c in cfg.categories" :key="c"><th scope="row">{{ c }}</th><td>≤ {{ cfg.density[c].lightMax }}</td><td>≤ {{ cfg.density[c].moderateMax }}</td><td>&gt; {{ cfg.density[c].moderateMax }}</td></tr></tbody></table>
          <p class="muted small">Seuils appliqués aux kcal arrondies à l'unité, identiques pour le recueil et les repas perso.</p>
        </div>
        <div class="box"><h4>Tags calculés</h4>
          <ul>
            <li><b>{{ cfg.autoTags.okBeforeEffort.label }}</b> : fibres ≤ {{ cfg.autoTags.okBeforeEffort.maxFiber }} g ({{ cfg.autoTags.okBeforeEffort.categories.join(', ') }}).</li>
            <li><b>{{ cfg.autoTags.highProtein.label }}</b> : au moins {{ cfg.autoTags.highProtein.minProtein }} g de protéines.</li>
            <li><b>{{ cfg.autoTags.highFiber.label }}</b> : au moins {{ cfg.autoTags.highFiber.minFiber }} g de fibres.</li>
            <li><b>{{ cfg.autoTags.seasonal.label }}</b> : le repas contient un aliment qui a une saison (la saison est indiquée).</li>
          </ul>
        </div>
      </div>
    </section>`,
};
