// src/components/sync/HistoryDialog.js — dialogue « Historique » : liste paginée des versions du fichier de synchronisation, une ligne par version.
// Entrées : prop facultative `focus` (id de catégorie cochée d'office dans le panneau d'une version) ; `historyAvailable`, `loadHistory` du store ; state.sync.deviceId.
// Sorties : ouvre le panneau d'une version (HistoryVersion.js) ; se ferme après une restauration réussie ; « Ouvrir Synchronisation » remplace ce dialogue par celui de la synchronisation.

import { computed, nextTick, onMounted, reactive, ref } from '../../vue.js';
import * as S from '../../store.js';
import Modal from '../common/Modal.js';
import HistoryVersion from './HistoryVersion.js';
import { HELP, LOADING, EMPTY, UNAVAILABLE, listAnnouncement, moreAnnouncement, mergeEntries, versionAriaLabel, versionLine } from './history-labels.js';

export default {
  components: { Modal, HistoryVersion },
  props: { focus: { type: String, default: '' } },
  emits: ['close'],
  setup(_, { emit }) {
    const avail = ref(S.historyAvailable());
    const h = reactive({ phase: avail.value.ok ? 'loading' : 'unavailable', error: '', entries: [], hasMore: false, page: 1, moreBusy: false, moreError: '', current: null, announce: '' });
    const listEl = ref(null);
    const closeBtn = ref(null);
    const rows = computed(() => h.entries.map((e) => ({ ...versionLine(e, { deviceId: S.state.sync.deviceId }), aria: versionAriaLabel(e), entry: e })));
    let seq = 0;
    const rowButton = (id) => listEl.value?.querySelector(`[data-version="${id}"]`);
    /** Le focus reste sur « Fermer » pendant un état sans liste ; il passe à la première ligne quand elle arrive, sauf si l'utilisateur est déjà ailleurs. */
    const focusFirstRow = () => nextTick(() => {
      const active = globalThis.document.activeElement;
      const box = closeBtn.value?.closest('.modal');
      if (active === closeBtn.value || active === box || !box?.contains(active)) listEl.value?.querySelector('[data-version]')?.focus();
    });
    const load = async () => {
      avail.value = S.historyAvailable();
      h.error = ''; h.announce = '';
      if (!avail.value.ok) { h.phase = 'unavailable'; nextTick(() => closeBtn.value?.focus()); return; }
      h.phase = 'loading';
      const mine = (seq += 1);
      const res = await S.loadHistory({ page: 1 });
      if (mine !== seq) return;
      if (!res.ok) { h.phase = 'error'; h.error = res.message; nextTick(() => closeBtn.value?.focus()); return; }
      h.entries = res.entries; h.hasMore = res.hasMore; h.page = 1; h.moreError = '';
      h.phase = 'ready';
      h.announce = res.entries.length > 0 ? listAnnouncement(res.entries.length, res.hasMore) : '';
      if (res.entries.length > 0) focusFirstRow();
    };
    const more = async () => {
      if (h.moreBusy) return; // le bouton n'est pas désactivé pendant l'attente (il perdrait le focus)
      h.moreBusy = true; h.moreError = '';
      try {
        const res = await S.loadHistory({ page: h.page + 1 });
        if (!res.ok) { h.moreError = res.message; return; }
        const before = h.entries.length;
        h.entries = mergeEntries(h.entries, res.entries);
        h.hasMore = res.hasMore; h.page += 1;
        h.announce = moreAnnouncement(h.entries.length - before);
        const first = h.entries[before];
        if (first) nextTick(() => rowButton(first.id)?.focus()); // le bouton « Voir plus » peut disparaître : le focus va à la première ligne ajoutée
      } finally { h.moreBusy = false; }
    };
    const open = (entry) => { h.current = entry; };
    const back = () => { const id = h.current?.id; h.current = null; nextTick(() => (rowButton(id) ?? closeBtn.value)?.focus()); };
    const openSync = () => {
      if (S.state.ui.dialogs.some((d) => d.name === 'sync')) emit('close'); // déjà dessous : la fermeture y revient
      else S.replaceDialog('sync');
    };
    load();
    onMounted(() => closeBtn.value?.focus()); // pas de liste encore : le focus initial va au choix sûr, « Fermer » (il passe à la première ligne dès qu'elle arrive)
    return { h, avail, rows, listEl, closeBtn, load, more, open, back, openSync, close: () => emit('close'), HELP, LOADING, EMPTY, UNAVAILABLE };
  },
  template: `
    <modal title="Historique" wide @close="close">
      <history-version v-if="h.current" :entry="h.current" :focus="focus" @back="back" @done="close" />
      <div v-else ref="listEl">
        <p class="sr-only" role="status">{{ h.announce }}</p>

        <template v-if="h.phase === 'unavailable'">
          <p role="status">{{ UNAVAILABLE[avail.reason] }}</p>
          <button v-if="avail.reason === 'off'" type="button" class="btn" @click="openSync">Ouvrir Synchronisation</button>
        </template>
        <p v-else-if="h.phase === 'loading'" class="muted" role="status">{{ LOADING }}</p>
        <div v-else-if="h.phase === 'error'" class="hist-fail">
          <p class="errors" role="alert">{{ h.error }}</p>
          <button type="button" class="btn" @click="load">Réessayer</button>
        </div>
        <p v-else-if="rows.length === 0" role="status">{{ EMPTY }}</p>

        <template v-else>
          <p class="muted small">{{ HELP }}</p>
          <ul class="hist-list">
            <li v-for="r in rows" :key="r.id" class="hist-row">
              <div class="hist-text">
                <p class="hist-head"><span class="hist-when">{{ r.when }}</span> <b>{{ r.subject }}</b><span v-if="r.origin" class="muted small"> · {{ r.origin }}</span></p>
                <ul v-if="r.bullets.length" class="hist-bullets">
                  <li v-for="b in r.bullets" :key="b">{{ b }}</li>
                </ul>
                <p v-if="r.more" class="muted small">+ {{ r.more }} autres</p>
              </div>
              <button type="button" class="btn sm" :data-version="r.id" :aria-label="r.aria" @click="open(r.entry)">Voir et restaurer</button>
            </li>
          </ul>
          <p v-if="h.moreError" class="errors" role="alert">{{ h.moreError }}</p>
          <p v-if="h.hasMore" class="hist-more"><button type="button" class="btn" @click="more">Voir plus</button></p>
        </template>
      </div>
      <template #footer><button type="button" class="btn" ref="closeBtn" @click="close">Fermer</button></template>
    </modal>`,
};
