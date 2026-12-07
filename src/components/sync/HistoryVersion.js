// src/components/sync/HistoryVersion.js — panneau d'une version de l'historique : ce que changerait chaque catégorie, cases à cocher et restauration.
// Entrées : `entry` ({ id, at, message }), `focus` (id de catégorie cochée d'office si elle diffère) ; `previewVersion` et `restoreVersion` du store.
// Sorties : événements `back` (retour à la liste) et `done` (restauration réussie, le toast vient du store) ; aucune écriture hors de `restoreVersion`.

import { computed, onMounted, reactive, ref } from '../../vue.js';
import * as S from '../../store.js';
import { CATEGORIES } from '../../sync/restore.js';
import { IDENTICAL, LOADING, SAVED_NOTE, checkedByDefault, differenceText, folded, restoreLabel, versionLine } from './history-labels.js';

export default {
  props: { entry: { type: Object, required: true }, focus: { type: String, default: '' } },
  emits: ['back', 'done'],
  setup(props, { emit }) {
    const v = reactive({ phase: 'loading', categories: [], error: '', kind: '', checked: [], open: [], busy: false });
    const backBtn = ref(null);
    const line = computed(() => versionLine(props.entry, { deviceId: S.state.sync.deviceId }));
    const selected = computed(() => CATEGORIES.map((c) => c.id).filter((id) => v.checked.includes(id)));
    const canRestore = computed(() => v.phase === 'ready' && selected.value.length > 0);
    const load = async () => {
      v.phase = 'loading'; v.error = '';
      const res = await S.previewVersion(props.entry.id);
      if (!res.ok) { v.phase = 'error'; v.kind = res.kind; v.error = res.message; return; }
      v.categories = res.categories;
      v.checked = checkedByDefault(res.categories, props.focus);
      v.phase = 'ready';
    };
    const restore = async () => {
      if (v.busy || !canRestore.value) return; // une seule restauration à la fois ; le bouton n'est pas désactivé pendant l'attente (il perdrait le focus)
      v.busy = true; v.error = '';
      try {
        const res = await S.restoreVersion(props.entry.id, selected.value);
        if (res.ok) emit('done');
        else v.error = res.message; // les cases restent cochées
      } finally { v.busy = false; }
    };
    const toggleFold = (id) => { v.open = v.open.includes(id) ? v.open.filter((x) => x !== id) : [...v.open, id]; };
    load();
    onMounted(() => backBtn.value?.focus()); // la liste a disparu avec le focus : il revient au bouton « Retour »
    return { v, line, backBtn, selected, canRestore, load, restore, toggleFold, folded, differenceText, label: restoreLabel, LOADING, IDENTICAL, SAVED_NOTE, back: () => emit('back') };
  },
  template: `
    <section class="hist-version" aria-labelledby="hist-version-title">
      <p><button type="button" class="btn sm" ref="backBtn" @click="back">← Retour</button></p>
      <h3 id="hist-version-title">Version du {{ line.when }}</h3>
      <p class="muted">{{ line.subject }}</p>

      <p v-if="v.phase === 'loading'" class="muted" role="status">{{ LOADING }}</p>
      <div v-else-if="v.phase === 'error'" class="hist-fail">
        <p class="errors" role="alert">{{ v.error }}</p>
        <button v-if="v.kind !== 'blocked'" type="button" class="btn" @click="load">Réessayer</button>
      </div>

      <template v-else>
        <ul class="hist-cats">
          <li v-for="c in v.categories" :key="c.id" class="hist-cat" :class="{ same: !c.differs }">
            <label>
              <input type="checkbox" :value="c.id" v-model="v.checked" :disabled="!c.differs">
              <b>{{ c.label }}</b>
              <span class="muted small"> : {{ c.differs ? differenceText(c.count) : IDENTICAL }}</span>
            </label>
            <template v-if="c.differs">
              <ul class="hist-lines">
                <li v-for="l in folded(c.lines, v.open.includes(c.id)).shown" :key="l.key + l.text">{{ l.text }}</li>
              </ul>
              <button v-if="folded(c.lines).hidden > 0" type="button" class="linklike small" :aria-expanded="v.open.includes(c.id)" @click="toggleFold(c.id)">{{ v.open.includes(c.id) ? 'Replier' : 'Voir tout (' + folded(c.lines).hidden + ' de plus)' }}</button>
            </template>
          </li>
        </ul>
        <p v-if="v.error" class="errors" role="alert">{{ v.error }}</p>
        <div class="hist-restore">
          <button type="button" class="btn primary" :disabled="!canRestore" :aria-busy="v.busy" @click="restore">{{ label(selected.length) }}</button>
          <p class="muted small">{{ SAVED_NOTE }}</p>
        </div>
      </template>
    </section>`,
};
