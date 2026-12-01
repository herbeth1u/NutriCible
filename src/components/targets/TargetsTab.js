// src/components/targets/TargetsTab.js — « Cibles et hypothèses » : méthode (formules et coefficients génériques de config.json), cibles par jour de la semaine type
// (calculées depuis Mon profil et le budget de chaque jour), bilan de la semaine (TargetsBalance), règles de densité et de tags.
import { computed } from '../../vue.js';
import * as C from '../../calc.js';
import * as S from '../../store.js';
import TargetsBalance from './TargetsBalance.js';

export default {
  components: { TargetsBalance },
  setup() {
    const cfg = S.config;
    const range = computed(() => {
      const p = S.state.user.profile; // lu dans le computed : le profil est remplacé à chaque enregistrement
      return p.weightMinKg && p.weightMaxKg && p.weightKg ? { min: p.weightMinKg, max: p.weightMaxKg, ok: p.weightKg >= p.weightMinKg && p.weightKg <= p.weightMaxKg } : null;
    });
    return {
      cfg, week: S.week, plan: S.weekPlan, targets: S.weekTargets, status: S.profileStatus, range,
      profile: () => S.openDialog('profile'), kcal: C.fmtKcal, g: C.fmtG, n: C.fmtNum,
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
        <li><b>Cheat meal</b> : un repas de {{ n(cfg.cheat.kcal) }} kcal ; la demande du jour est alors le plus grand de {{ n(cfg.cheat.kcal) }} kcal et de la dépense. Le surplus de la semaine est remboursé par des coupes égales sur les jours sans cheat meal (au plus {{ n(cfg.balance.cutCap * 100) }} % de la dépense hors entraînement par jour) ; le jour qui précède une grosse sortie ({{ n(cfg.balance.eveBonus.fromActive) }} kcal actives ou plus) reçoit un bonus facultatif de {{ n(cfg.balance.eveBonus.rate * 100) }} % des calories actives de la sortie (au plus {{ n(cfg.balance.eveBonus.maxKcal) }} kcal), repris sur le jour de la sortie.</li>
        <li><b>Cible du jour</b> = son <b>budget</b> : dépense, plus le cheat meal, moins la coupe de remboursement, plus ou moins le bonus. <b>Protéines</b> : {{ cfg.calc.protein.minPerKg }} à {{ cfg.calc.protein.maxPerKg }} g/kg. <b>Lipides</b> : de {{ n(cfg.calc.fatPerKg.rest, 1) }} g/kg à 0 kcal actives à {{ n(cfg.calc.fatPerKg.active, 1) }} g/kg dès {{ n(cfg.calc.fatPerKg.fullAt) }} kcal actives, interpolés entre les deux. <b>Glucides</b> : le reste des kcal. <b>Fibres</b> : {{ cfg.calc.fiberPer1000kcal }} g pour 1 000 kcal.</li>
        <li>Objectif : <b>maintien du poids</b>. La somme des budgets de la semaine est égale à la somme des dépenses plus le surplus que les coupes ne peuvent pas rembourser (affiché dans le bilan, jamais caché).</li>
      </ol>

      <h3>Cibles par jour de la semaine type</h3>
      <p v-if="!plan" class="muted small">Les cibles de chaque jour (dépense, budget, macros) apparaissent dès que Mon profil est complet ; les calories actives et le cheat meal se règlent dans le bilan ci-dessous.</p>
      <div v-else class="table-wrap">
        <table class="targets">
          <caption class="sr-only">Cibles par jour de la semaine type</caption>
          <thead><tr><th scope="col">Jour</th><th scope="col">Calories actives</th><th scope="col">Cheat meal</th><th scope="col">Dépense</th><th scope="col">Budget</th><th scope="col">Protéines g</th><th scope="col">Glucides g (g/kg)</th><th scope="col">Lipides g</th><th scope="col">Fibres g</th></tr></thead>
          <tbody>
            <tr v-for="(w, i) in week" :key="w.label"><th scope="row">{{ w.label }}</th><td>{{ kcal(w.active) }}</td><td>{{ w.cheat ? 'oui' : 'non' }}</td>
              <td>{{ kcal(plan.rows[i].expenditure) }}</td><td><b>{{ kcal(plan.rows[i].budget) }}</b></td>
              <td>{{ g(targets[i].protein.min) }}–{{ g(targets[i].protein.max) }}</td><td>{{ g(targets[i].carbs) }} ({{ n(targets[i].carbsPerKg, 1) }})</td><td>{{ g(targets[i].fat) }}</td><td>{{ g(targets[i].fiber) }}</td></tr>
          </tbody>
        </table>
      </div>

      <targets-balance />

      <h3>Règles automatiques</h3>
      <div class="grid2">
        <div class="box"><h4>Densité (kcal du repas, par catégorie)</h4>
          <div class="table-wrap"><table class="mini"><thead><tr><th scope="col">Catégorie</th><th scope="col">🟢 Léger</th><th scope="col">🟡 Modéré</th><th scope="col">🔴 Dense</th></tr></thead>
            <tbody><tr v-for="c in cfg.categories" :key="c"><th scope="row">{{ c }}</th><td>≤ {{ cfg.density[c].lightMax }}</td><td>≤ {{ cfg.density[c].moderateMax }}</td><td>&gt; {{ cfg.density[c].moderateMax }}</td></tr></tbody></table></div>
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
