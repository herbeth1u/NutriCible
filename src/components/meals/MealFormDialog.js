// src/components/meals/MealFormDialog.js — créer, modifier ou dupliquer un repas perso.
// Aperçu en direct via la même fonction de calcul que le recueil (resolveMeal) : kcal, macros, densité, tags.
// Volet IA facultatif dans tous les modes (AiReplyPanel) : une réponse acceptée remplit nom, préparation, note et tags du formulaire ; rien n'est enregistré avant « Enregistrer ».
import { computed, reactive, ref, watch } from '../../vue.js';
import * as C from '../../calc.js';
import * as S from '../../store.js';
import { variantBase } from '../../substitute.js';
import { formNameSuggestion, swapsOf, withOrigin } from '../../variants/form-name.js';
import { fillDraft } from '../../ai/patch.js';
import Modal from '../common/Modal.js';
import FoodPicker from '../common/FoodPicker.js';
import AiReplyPanel from '../common/AiReplyPanel.js';
import SubstitutePanel from '../substitution/SubstitutePanel.js';

export default {
  components: { Modal, FoodPicker, SubstitutePanel, AiReplyPanel },
  props: {
    draft: { type: Object, required: true },
    mode: { type: String, default: 'create' },
    // Renseigné quand le dialogue vient d'une substitution : { replace (où mettre la variante, voir store.applyReplace), sourceMealId }.
    substitution: { type: Object, default: null },
  },
  emits: ['close'],
  setup(props, { emit }) {
    const cfg = S.config;
    const d = reactive({ id: props.draft.id ?? null, name: props.draft.name, category: props.draft.category || 'Dîner', tags: [...props.draft.tags], time: props.draft.time ?? null, notes: props.draft.notes ?? '', prep: props.draft.prep ?? '', variant: props.draft.variant ?? '' });
    // Nom automatique (duplication, édition, substitution ; pas en création) : chaque ligne garde `from` = aliment de même rang du repas d'origine (champ local, jamais enregistré).
    const auto = props.mode !== 'create';
    const origin = props.substitution ? S.mealIdx.value.get(props.substitution.sourceMealId) ?? null : null;
    const originIds = !auto ? null : origin ? origin.lines.filter((l) => l.kind === 'food').map((l) => l.id) : props.draft.items.map(([id]) => id);
    const openName = props.draft.name;
    const lines = reactive(withOrigin(props.draft.items.map(([id, g]) => ({ id, g })), originIds));
    const internal = reactive(props.draft.internal.map(([id, g]) => ({ id, g })));
    const disp = reactive({});
    const food = (id) => S.foodIdx.value.get(id) ?? null;
    const stateOf = (l) => disp[l.id] ?? C.weighState(food(l.id));
    const shown = (l) => { const f = food(l.id); return Math.round((f && f.convertible ? C.convertQty(f, l.g, f.state, stateOf(l)) : l.g) * 10) / 10; };
    const setQty = (l, v) => { const f = food(l.id); const n = +v; l.g = f && f.convertible ? C.convertQty(f, n, stateOf(l), f.state) : n; };
    const portions = (l) => { const p = food(l.id)?.portion; return p ? Math.round((l.g / p.g) * 100) / 100 : null; };
    const setPortions = (l, v) => { const p = food(l.id)?.portion; if (p && +v >= 0) l.g = Math.round(+v * p.g * 10) / 10; };
    const add = (id) => { const f = food(id); lines.push({ id, g: f && f.portion ? f.portion.g : 100, from: null }); };
    const nameTouched = ref(false); // vrai dès la première saisie dans « Nom » : le nom n'est plus jamais écrasé
    const suggestion = computed(() => (auto ? formNameSuggestion(variantBase(origin ? origin.name : openName), swapsOf(lines), { foodIdx: S.foodIdx.value, config: S.config.value, names: S.mealNames(d.id) }) : null));
    watch(suggestion, (n) => { if (auto && !nameTouched.value) d.name = n ?? openName; });
    const useSuggestion = () => { d.name = suggestion.value; nameTouched.value = false; };
    const toggle = (arr, v) => { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v); };

    const def = () => ({ ...d, time: d.time === '' || d.time === null ? null : +d.time, items: lines.map((l) => [l.id, +l.g]), internal: internal.map((l) => [l.id, +l.g]) });
    const preview = computed(() => C.resolveMeal({ ...def(), id: d.id ?? 'brouillon', origin: 'perso' }, S.resolveCtx.value));
    // Volet IA : le repas du formulaire tel qu'il est, avec le changement d'aliment si la fiche vient d'une substitution ; une réponse acceptée remplace nom, préparation, note et tags.
    const aiItems = computed(() => { const it = S.formAiItem(def(), { stateOf: (f) => disp[f.id] ?? C.weighState(f), substitution: props.substitution }); return it ? [it] : []; });
    const aiDone = (n) => (n ? "Formulaire rempli : relis le nom, la préparation, la note et les tags avant d'enregistrer." : 'Réponse valide : elle ne change rien au texte actuel.');
    const aiApply = ([r]) => {
      if (!r) return;
      const out = fillDraft(d, r.patch);
      d.name = out.name; d.prep = out.prep; d.notes = out.notes; d.tags = out.tags;
      nameTouched.value = true; // le nom de l'IA n'est plus écrasé par le nom automatique
    };
    const errors = computed(() => {
      const e = [];
      if (!d.name.trim()) e.push('Le nom est obligatoire.');
      else if (C.nameTaken(d.name, S.mealNames(d.id))) e.push('Un repas porte déjà ce nom : choisis un nom unique.');
      if (!lines.length && !internal.length) e.push('Ajoute au moins un aliment.');
      if ([...lines, ...internal].some((l) => !(+l.g > 0))) e.push('Chaque quantité doit être supérieure à zéro.');
      if (lines.some((l) => !food(l.id))) e.push('Un aliment a été supprimé : retire cette ligne ou restaure l\'aliment.');
      return e;
    });
    // Substitution intégrée : le panneau s'ouvre sous la ligne choisie ; on peut substituer plusieurs aliments avant d'enregistrer.
    const subOpen = ref(null);
    const toggleSub = (i) => { subOpen.value = subOpen.value === i ? null : i; };
    const pickSub = (i, { foodId, qty }) => { lines.splice(i, 1, { id: foodId, g: qty, from: lines[i].from }); subOpen.value = null; };
    const removeLine = (i) => { lines.splice(i, 1); subOpen.value = null; };
    const source = computed(() => (props.substitution ? S.mealIdx.value.get(props.substitution.sourceMealId) ?? null : null));
    const target = computed(() => (props.substitution?.replace && source.value ? props.substitution.replace : null));

    // Garde-fou : si une variante identique existe déjà, on la propose au lieu d'en créer une nouvelle.
    const twin = computed(() => (props.substitution && lines.length && lines.every((l) => food(l.id)) ? S.findIdentical(def()) : null));
    const useTwin = () => {
      const t = twin.value;
      if (!t) return;
      if (target.value && S.applyReplace(target.value, t.id)) {
        S.toast(`« ${t.name} » existe déjà : il remplace « ${source.value.name} » dans ${S.replaceLabel(target.value)}.`);
        S.closeAllDialogs();
      } else {
        S.closeAllDialogs();
        S.openMealSheet(t.id);
      }
    };

    const save = () => {
      if (errors.value.length) return;
      const name = d.name.trim();
      const id = S.saveMeal(def());
      if (props.substitution) {
        const replaced = !!target.value && S.applyReplace(target.value, id);
        S.toast(replaced ? `Variante « ${name} » enregistrée : elle remplace « ${source.value.name} » dans ${S.replaceLabel(target.value)}.` : `Variante « ${name} » ajoutée à ta bibliothèque.`);
        S.closeAllDialogs();
        return;
      }
      S.toast(props.mode === 'edit' ? 'Repas enregistré.' : 'Repas ajouté à ta bibliothèque.');
      emit('close');
    };
    const title = { create: 'Créer mon repas', edit: 'Modifier mon repas', duplicate: 'Dupliquer ce repas' }[props.mode];
    return { aiItems, aiApply, aiDone, analyze: S.aiReply, cfg, d, auto, nameTouched, suggestion, useSuggestion, lines, internal, disp, food, stateOf, shown, setQty, portions, setPortions, add, toggle, removeLine, subOpen, toggleSub, pickSub, source, target, replaceLabel: computed(() => S.replaceLabel(target.value)), twin, useTwin, preview, errors, save, title, kcal: C.fmtKcal, g: C.fmtG, unitOf: C.unitOf, nameOf: (id) => S.internalIdx.value.get(id)?.name ?? id };
  },
  template: `
    <modal :title="title" wide @close="$emit('close')">
      <form class="form" @submit.prevent="save">
        <div class="grid2">
          <label>Nom <input v-model="d.name" required maxlength="120" aria-describedby="meal-err" @input="nameTouched = true"></label>
          <label>Catégorie <select v-model="d.category"><option v-for="c in cfg.categories" :key="c" :value="c">{{ c }}</option></select></label>
          <label>Temps de préparation (min) <input type="number" min="0" step="1" v-model="d.time"></label>
        </div>
        <p v-if="auto" class="muted small" aria-live="polite">{{ !nameTouched && suggestion ? "Nom proposé d'après le remplacement ; modifie-le pour le garder tel quel." : '' }}<button v-if="nameTouched && suggestion && suggestion !== d.name" type="button" class="btn sm" @click="useSuggestion">Utiliser le nom proposé : {{ suggestion }}</button></p>
        <fieldset class="pills"><legend>Tags manuels</legend>
          <button v-for="t in cfg.manualTags" :key="t" type="button" class="pill" :class="{ on: d.tags.includes(t) }" :aria-pressed="d.tags.includes(t)" @click="toggle(d.tags, t)">{{ t }}</button>
        </fieldset>

        <p v-if="source" class="notice small">Variante préremplie à partir de « {{ source.name }} ». Utilise ⇄ sur une ligne pour substituer d'autres aliments avant d'enregistrer.<template v-if="target"> À l'enregistrement, elle remplace « {{ source.name }} » dans {{ replaceLabel }}<template v-if="target.where === 'plan'"> (les portions du jour sont recalculées)</template><template v-else>, avec la même portion</template>.</template> Si tu fermes cette fenêtre, rien ne change.</p>
        <h3>Ingrédients</h3>
        <ul class="lines">
          <template v-for="(l, i) in lines" :key="i">
          <li :class="{ missing: !food(l.id) }">
            <span class="n">{{ food(l.id) ? food(l.id).name : '⚠ aliment supprimé (' + l.id + ')' }}</span>
            <label class="inline"><span class="sr-only">Quantité</span>
              <input type="number" min="0" step="any" :value="shown(l)" @input="setQty(l, $event.target.value)"> {{ unitOf(food(l.id)) }}
            </label>
            <label v-if="food(l.id) && food(l.id).portion" class="inline"><span class="sr-only">Portions</span>
              <input type="number" min="0" step="0.5" :value="portions(l)" @input="setPortions(l, $event.target.value)"> × {{ food(l.id).portion.label }}
            </label>
            <span v-if="food(l.id) && food(l.id).convertible" class="seg" role="group" aria-label="État de pesée">
              <button type="button" :aria-pressed="stateOf(l) === 'cru'" @click="disp[l.id] = 'cru'">{{ food(l.id).state === 'surgelé' ? 'Surgelé' : 'Cru' }}</button>
              <button type="button" :aria-pressed="stateOf(l) === 'cuit'" @click="disp[l.id] = 'cuit'">Cuit</button>
            </span>
            <button v-if="food(l.id)" type="button" class="icon subbtn" :aria-expanded="subOpen === i" :aria-label="'Substituer ' + food(l.id).name" title="Substituer cet aliment" @click="toggleSub(i)">⇄</button>
            <button type="button" class="icon" @click="removeLine(i)" :aria-label="'Retirer la ligne ' + (food(l.id) ? food(l.id).name : l.id)">✕</button>
          </li>
          <li v-if="subOpen === i && food(l.id)" class="sub-embedded">
            <substitute-panel :food-id="l.id" :qty="+l.g" @pick="pickSub(i, $event)" />
            <button type="button" class="btn sm" @click="subOpen = null">Fermer la substitution</button>
          </li>
          </template>
          <li v-for="(l, i) in internal" :key="'i' + i" class="internal">
            <span class="n">{{ nameOf(l.id) }} <small class="muted">(ingrédient de la recette)</small></span>
            <label class="inline"><span class="sr-only">Quantité</span><input type="number" min="0" step="any" v-model.number="l.g"> g</label>
          </li>
        </ul>
        <p v-if="!lines.length && !internal.length" class="empty">Aucun ingrédient pour l'instant.</p>
        <details open><summary>Ajouter un aliment</summary><food-picker @pick="add" /></details>

        <label>Préparation <textarea rows="3" v-model="d.prep"></textarea></label>
        <label>Variante <textarea rows="2" v-model="d.variant"></textarea></label>
        <label>Notes <textarea rows="2" v-model="d.notes"></textarea></label>

        <ai-reply-panel :items="aiItems" :analyze="analyze" action-label="Remplir le formulaire" one="repas" many="repas" :done-text="aiDone" @apply="aiApply" />

        <div class="preview" :class="'d-' + preview.density.id" aria-live="polite">
          <b>Aperçu :</b> {{ kcal(preview.totals.kcal) }} kcal · P {{ g(preview.totals.protein) }} g · G {{ g(preview.totals.carbs) }} g · L {{ g(preview.totals.fat) }} g · F {{ g(preview.totals.fiber) }} g
          · {{ preview.density.emoji }} {{ preview.density.label }}
          <span v-for="t in preview.tags" :key="t" class="badge soft">{{ t }}</span>
        </div>
        <p v-if="twin" class="notice" role="status">
          Un repas identique existe déjà : <b>« {{ twin.name }} »</b>. <template v-if="target">Utilise-le au lieu de créer un doublon.</template><template v-else>Ouvre-le plutôt que de créer un doublon.</template>
        </p>
        <ul id="meal-err" class="errors" role="alert"><li v-for="e in errors" :key="e">{{ e }}</li></ul>
      </form>
      <template #footer>
        <button type="button" class="btn" @click="$emit('close')">Annuler</button>
        <template v-if="twin">
          <button type="button" class="btn" :disabled="errors.length > 0" @click="save">Enregistrer quand même</button>
          <button type="button" class="btn primary" @click="useTwin">{{ target ? 'Utiliser « ' + twin.name + ' »' : 'Ouvrir « ' + twin.name + ' »' }}</button>
        </template>
        <button v-else type="button" class="btn primary" :disabled="errors.length > 0" @click="save">Enregistrer</button>
      </template>
    </modal>`,
};
