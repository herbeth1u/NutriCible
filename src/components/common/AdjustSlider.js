// src/components/common/AdjustSlider.js — curseur d'ajustement de portions (semaine, jour) avec boutons « − » et « + » : sur mobile, un curseur seul se règle mal au pas près.
// Entrées (props) : modelValue (facteur), min, max, step (pas du curseur), nudge (pas des boutons, 0,05 par défaut), label (nom accessible du curseur).
// Sortie : update:modelValue (nombre). Les boutons ajoutent ou retirent `nudge` au facteur actuel (arrondi au centième) et restent dans [min, max] ; un bouton est
// désactivé à la borne.
import { computed } from '../../vue.js';

const r2 = (n) => Math.round(n * 100) / 100;

export default {
  props: {
    modelValue: { type: Number, required: true },
    min: { type: Number, required: true },
    max: { type: Number, required: true },
    step: { type: Number, default: 0.01 },
    nudge: { type: Number, default: 0.05 },
    label: { type: String, required: true },
    describedby: { type: String, default: undefined },
  },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    const move = (dir) => emit('update:modelValue', Math.min(props.max, Math.max(props.min, r2(props.modelValue + dir * props.nudge))));
    const fmt = (n) => String(n).replace('.', ',');
    return {
      atMin: computed(() => props.modelValue <= props.min),
      atMax: computed(() => props.modelValue >= props.max),
      down: () => move(-1), up: () => move(1), fmt,
      onInput: (e) => emit('update:modelValue', Number(e.target.value)),
    };
  },
  template: `
    <div class="adjust-slider">
      <button type="button" class="btn sm" :disabled="atMin" :aria-label="label + ' : diminuer de ' + fmt(nudge)" @click="down">−</button>
      <input type="range" :min="min" :max="max" :step="step" :value="modelValue" :aria-label="label" :aria-describedby="describedby" @input="onInput">
      <button type="button" class="btn sm" :disabled="atMax" :aria-label="label + ' : augmenter de ' + fmt(nudge)" @click="up">+</button>
    </div>`,
};
