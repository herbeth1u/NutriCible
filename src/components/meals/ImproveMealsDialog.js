// src/components/meals/ImproveMealsDialog.js — « Améliorer mes repas avec une IA » (lot D, 7.6 des specs) : un seul prompt pour tous les repas perso, aperçu avant / après, application.
// Entrées : S.improveItems (repas envoyés et non envoyés), S.improveReply (analyse du volet IA), S.improvePreview (cartes pour les repas cochés).
// Sorties : « Appliquer (N) » → S.applyImprove (une seule écriture, annulable depuis l'onglet Repas) puis ferme la boîte ; « Fermer » ne change rien.
import { computed, ref } from '../../vue.js';
import * as S from '../../store.js';
import Modal from '../common/Modal.js';
import AiReplyPanel from '../common/AiReplyPanel.js';

export default {
  components: { Modal, AiReplyPanel },
  emits: ['close'],
  setup(props, { emit }) {
    const sendable = computed(() => S.improveItems());
    const checked = ref([]); // repas cochés (identifiants) ; tous cochés à chaque nouvelle réponse acceptée
    const analyze = (sent, text, current) => {
      const r = S.improveReply(sent, text, current);
      checked.value = r.ok ? (S.improvePreview([])?.cards ?? []).map((c) => c.ref) : [];
      return r;
    };
    const pv = computed(() => S.improvePreview(checked.value));
    const apply = () => { if (S.applyImprove(checked.value).applied) emit('close'); };
    const doneText = (n) => (n ? `Réponse analysée : ${n} repas à améliorer. Relis l'aperçu ci-dessous, puis applique.` : 'Réponse valide : aucun repas à améliorer.');
    return {
      sendable, checked, pv, analyze, apply, doneText,
      all: () => { checked.value = (pv.value?.cards ?? []).map((c) => c.ref); },
      none: () => { checked.value = []; },
    };
  },
  template: `
    <modal title="Améliorer mes repas avec une IA" wide @close="$emit('close')">
      <p role="status"><b>{{ sendable.items.length }}</b> {{ sendable.items.length > 1 ? 'repas perso seront envoyés' : 'repas perso sera envoyé' }} dans un seul prompt.</p>
      <details v-if="sendable.skipped.length" class="improve-skipped"><summary>{{ sendable.skipped.length }} {{ sendable.skipped.length > 1 ? 'repas non envoyés' : 'repas non envoyé' }}</summary>
        <ul><li v-for="s in sendable.skipped" :key="s.id">{{ s.name }} : {{ s.reason }}</li></ul>
      </details>
      <p class="notice warn">Le texte de tes repas perso sera copié dans le prompt : relis-le avant de le coller dans une IA.</p>
      <ai-reply-panel open :items="sendable.items" :analyze="analyze" action-label="Analyser la réponse" :done-text="doneText" replace-note="Analyser n'écrit rien : tu choisis les repas à modifier dans l'aperçu, puis tu appliques. Un repas retouché entre-temps n'est jamais écrasé." />
      <section v-if="pv" class="improve-preview" aria-label="Aperçu avant / après">
        <p v-if="!pv.cards.length" class="notice info" role="status">Aucun repas à améliorer.</p>
        <template v-else>
          <div class="improve-bar">
            <b role="status">{{ pv.cards.length }} repas à améliorer sur {{ pv.total }} envoyés ; {{ pv.unchanged }} {{ pv.unchanged > 1 ? 'inchangés' : 'inchangé' }}</b>
            <button type="button" class="btn sm" @click="all">Tout cocher</button>
            <button type="button" class="btn sm" @click="none">Tout décocher</button>
          </div>
          <article v-for="c in pv.cards" :key="c.ref" class="improve-card" :class="{ off: !checked.includes(c.ref) }">
            <label class="improve-head"><input type="checkbox" :value="c.ref" v-model="checked" :aria-label="'Améliorer ' + c.name"><b>{{ c.name }}</b></label>
            <div class="improve-grid">
              <span class="muted small improve-col">Avant</span><span class="muted small improve-col">Après</span>
              <template v-for="r in c.rows" :key="r.key">
                <p class="improve-field"><span class="muted small">{{ r.label }}</span>{{ r.before || '(vide)' }}</p>
                <p class="improve-field improve-after"><span class="muted small">{{ r.label }}</span>{{ r.after }}</p>
              </template>
            </div>
            <p class="badges">
              <span v-for="t in c.tagsAdd" :key="'+' + t" class="badge info">+ {{ t }}</span>
              <span v-for="t in c.tagsRemove" :key="'-' + t" class="badge">− {{ t }}</span>
              <span v-if="c.touchesOffal" class="badge warn">modifie la règle des abats du Planificateur</span>
              <span v-if="c.stale" class="badge warn">modifié depuis la copie du prompt : sera ignoré</span>
              <span class="badge info">texte de l'IA</span>
            </p>
          </article>
        </template>
      </section>
      <template #footer>
        <button type="button" class="btn" @click="$emit('close')">Fermer</button>
        <button type="button" class="btn primary" :disabled="!pv || !checked.length" @click="apply">Appliquer ({{ checked.length }})</button>
      </template>
    </modal>`,
};
