// src/components/common/AiReplyPanel.js — volet repliable « Améliorer avec une IA » : copier le prompt, coller la réponse, l'analyser (7.4 des specs).
// Entrées : props `items` (repas du prompt, vides = copie désactivée), `analyze(itemsEnvoyés, texte, itemsActuels)` (S.aiReply), `actionLabel`, `one` / `many` (nom des repas), `doneText(n)`.
// Sorties : émet `apply` avec les changements `{ id, ref, patch }` d'une réponse acceptée ; une réponse refusée ou incomplète n'émet rien. Le composant n'écrit nulle part.
import { computed, ref } from '../../vue.js';
import * as C from '../../calc.js';
import * as S from '../../store.js';

export default {
  props: {
    items: { type: Array, required: true },
    analyze: { type: Function, required: true },
    actionLabel: { type: String, default: 'Appliquer la réponse' },
    one: { type: String, default: 'repas' },
    many: { type: String, default: 'repas' },
    doneText: { type: Function, default: null },
    replaceNote: { type: String, default: "Appliquer remplace le nom, la préparation, la note et les tags actuels, même retouchés à la main." },
  },
  emits: ['apply'],
  setup(props, { emit }) {
    const text = ref('');
    const result = ref(null);
    const sent = ref(null); // les repas du dernier prompt copié : la réponse est analysée contre eux
    const reading = ref(false);
    const prompt = computed(() => (props.items.length ? S.aiPrompt(props.items) : ''));
    const copy = () => {
      sent.value = JSON.parse(JSON.stringify(props.items));
      S.copyWithToast(prompt.value, `Prompt copié (${C.fmtNum(prompt.value.length)} caractères).`);
    };
    const run = () => {
      const r = props.analyze(sent.value ?? props.items, text.value, props.items);
      result.value = r;
      if (r.ok) emit('apply', r.patches);
    };
    const done = computed(() => {
      const n = result.value?.patches.length ?? 0;
      if (props.doneText) return props.doneText(n);
      return n ? `Réponse appliquée à ${n} ${n > 1 ? props.many : props.one}. Relis les noms et textes avant d'enregistrer.` : 'Réponse valide : elle ne change rien au texte actuel.';
    });
    const offal = computed(() => (result.value?.ok ? result.value.patches.filter((p) => p.patch.touchesOffal).map((p) => `[${p.id}]`) : []));
    return { text, result, reading, prompt, copy, run, done, offal, size: computed(() => C.fmtNum(prompt.value.length)) };
  },
  template: `
    <details class="ai-panel">
      <summary>Améliorer avec une IA (facultatif)</summary>
      <p class="muted small">Facultatif. Copie ce texte dans l'IA de ton choix (aucun compte NutriCible, aucun contexte n'est nécessaire), puis colle sa réponse ci-dessous. L'IA rédige le nom, la préparation, la note et les tags : elle ne calcule rien.</p>
      <div class="ai-step">
        <b>1. Prompt</b>
        <button type="button" class="btn sm" :disabled="!items.length" @click="copy">Copier le prompt</button>
        <span v-if="items.length" class="muted small">{{ items.length }} {{ items.length > 1 ? many : one }}, {{ size }} caractères</span>
        <span v-else class="muted small">Ajoute au moins un ingrédient.</span>
      </div>
      <details v-if="items.length" class="ai-read" @toggle="reading = $event.target.open"><summary>Relire le texte à copier</summary>
        <textarea v-if="reading" readonly rows="8" :value="prompt" aria-label="Prompt à copier"></textarea>
      </details>
      <div class="ai-step"><b>2. Réponse</b></div>
      <label>Colle ici la réponse de l'IA <textarea v-model="text" rows="6" spellcheck="false"></textarea></label>
      <p class="muted small">{{ replaceNote }}</p>
      <p><button type="button" class="btn sm primary" :disabled="!text.trim()" @click="run">{{ actionLabel }}</button></p>
      <template v-if="result">
        <p v-if="!result.complete && result.errors.length === 0" class="notice" role="status">Réponse incomplète : {{ result.replies.size }} {{ result.replies.size > 1 ? many : one }} reçus sur {{ result.total }}. Demande la suite à l'IA dans la même discussion, puis colle ici la réponse complète : rien n'est appliqué tant qu'elle n'est pas complète.</p>
        <ul v-else-if="!result.ok" class="errors ai-list" role="alert"><li v-for="e in result.errors" :key="e">✕ {{ e }}</li></ul>
        <template v-else>
          <p class="notice info" role="status">{{ done }}</p>
          <ul v-if="result.warnings.length" class="ai-list ai-warn"><li v-for="w in result.warnings" :key="w">⚠ {{ w }}</li></ul>
          <p v-if="offal.length" class="badges"><span class="badge warn">{{ offal.join(' ') }} modifie la règle des abats du Planificateur</span></p>
        </template>
      </template>
    </details>`,
};
