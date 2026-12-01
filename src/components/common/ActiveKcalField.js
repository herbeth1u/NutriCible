// src/components/common/ActiveKcalField.js — saisie des calories actives d'un jour : champ numérique, curseur et quatre raccourcis (valeurs en kcal, sans nom).
// Le champ et le curseur sont deux vues de la même valeur. `update:modelValue` part à chaque frappe du champ, à la fin du geste du curseur (`change`, jamais
// pendant le glissement : un planning ne se régénère pas à chaque pixel) et au clic d'un raccourci. La valeur émise est un entier de 0 à `max` : une saisie vide,
// négative ou trop haute est corrigée (lue comme 0 ou ramenée au maximum), jamais refusée, et un message `aria-live` le dit.
// Entrées (props) : modelValue (calories actives), label, idPrefix (ids uniques sur la page), shortcuts (4 nombres), max, step, compact (étiquette et aide
// réservées aux lecteurs d'écran : pour une cellule de tableau). Sortie : update:modelValue.
import { computed, ref, watch } from '../../vue.js';
import { fmtKcal } from '../../calc.js';
import { readActiveInput } from '../../day.js';
import { activityNote } from '../../activity.js';

export default {
  props: {
    modelValue: { type: Number, default: 0 },
    label: { type: String, required: true },
    idPrefix: { type: String, required: true },
    shortcuts: { type: Array, default: () => [] },
    max: { type: Number, default: 6000 },
    step: { type: Number, default: 10 },
    compact: { type: Boolean, default: false },
  },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    const text = ref(String(props.modelValue)); // ce que le champ affiche : peut être vide ou hors bornes le temps de la frappe
    const value = computed(() => readActiveInput(text.value, props.max)); // ce qui en est lu : l'entier émis
    const note = computed(() => activityNote(text.value, props.max));
    // Le parent change la valeur (autre onglet, restauration, raccourci) : le champ la reprend, sauf si c'est déjà ce qu'il lit.
    watch(() => props.modelValue, (v) => { if (value.value !== v) text.value = String(v); });
    const send = () => emit('update:modelValue', value.value);
    return {
      text, value, note, kcal: fmtKcal,
      onInput: (e) => { text.value = e.target.value; send(); },
      onSlide: (e) => { text.value = e.target.value; }, // glissement : seule la vue change
      onSlideEnd: (e) => { text.value = e.target.value; send(); },
      onChange: () => { text.value = String(value.value); }, // à la sortie du champ : l'affichage prend la valeur lue (« 6001 » devient « 6000 »)
      pick: (v) => { text.value = String(readActiveInput(v, props.max)); send(); },
    };
  },
  template: `
    <div class="active-field" :class="{ compact }">
      <label :for="idPrefix + '-num'" class="active-label" :class="{ 'sr-only': compact }">{{ label }}</label>
      <small :id="idPrefix + '-help'" class="muted" :class="{ 'sr-only': compact }">Total actif du récapitulatif Garmin, marche comprise. Ne saisis pas les calories totales d'une activité : elles contiennent déjà le repos.</small>
      <div class="active-inputs">
        <input :id="idPrefix + '-num'" type="number" inputmode="numeric" min="0" :max="max" :step="step" :value="text" :aria-describedby="idPrefix + '-help ' + idPrefix + '-note'" @input="onInput" @change="onChange">
        <input type="range" min="0" :max="max" :step="step" :value="value" :aria-label="label + ' : curseur'" :aria-describedby="idPrefix + '-help'" @input="onSlide" @change="onSlideEnd">
      </div>
      <div class="seg active-shortcuts" role="group" :aria-label="'Raccourcis : ' + label">
        <button v-for="(s, k) in shortcuts" :key="k" type="button" :aria-pressed="value === s" :aria-label="'Régler à ' + kcal(s) + ' kcal actives'" @click="pick(s)">{{ kcal(s) }} kcal</button>
      </div>
      <small :id="idPrefix + '-note'" class="muted active-note" aria-live="polite">{{ note }}</small>
    </div>`,
};
