// src/components/sync/SyncIndicator.js — bouton d'état de la synchronisation dans l'en-tête (§ 7.1), visible sur tous les onglets ; ouvre le dialogue « Synchronisation ».
// Entrées : state.sync.status et state.sync.lastSyncAt (publiés par le store), l'horloge de la page (rafraîchissement de l'heure relative toutes les 30 s, onglet visible).
// Sorties : un bouton (icône, libellé court masqué sous 640 px, `aria-label` et `title` complets) et une zone `role="status"` qui n'annonce que les changements du § 7.1.

import { computed, onBeforeUnmount, onMounted, ref, watch } from '../../vue.js';
import * as S from '../../store.js';
import { createAnnouncer, describe } from './labels.js';

const REFRESH_MS = 30_000;

export default {
  setup() {
    const now = ref(Date.now());
    const said = ref('');
    const announce = createAnnouncer();
    const info = computed(() => describe(S.state.sync.status, { now: now.value, lastSyncAt: S.state.sync.lastSyncAt }));
    watch(() => S.state.sync.status, (status) => { const text = announce(status); if (text) said.value = text; }, { immediate: true });
    let timer = null;
    const visible = () => globalThis.document?.visibilityState !== 'hidden';
    const refresh = () => { now.value = Date.now(); };
    const onVisibility = () => { if (visible()) refresh(); };
    onMounted(() => {
      timer = setInterval(() => { if (visible()) refresh(); }, REFRESH_MS); // rien n'est rafraîchi tant que l'onglet est caché
      globalThis.document?.addEventListener('visibilitychange', onVisibility);
    });
    onBeforeUnmount(() => { clearInterval(timer); globalThis.document?.removeEventListener('visibilitychange', onVisibility); });
    return { info, said, open: () => S.openDialog('sync') };
  },
  template: `
    <span class="sync-wrap">
      <button type="button" class="btn sync-btn" :class="info.className" :data-status="info.status" :aria-label="info.label" :title="info.label" @click="open">
        <span class="sync-icon" :class="{ spin: info.spin }" aria-hidden="true">{{ info.icon }}<sup v-if="info.badge">{{ info.badge }}</sup></span>
        <span class="sync-short">{{ info.short }}</span>
      </button>
      <span class="sr-only" role="status" aria-live="polite" aria-atomic="true">{{ said }}</span>
    </span>`,
};
