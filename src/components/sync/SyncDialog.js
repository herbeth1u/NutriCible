// src/components/sync/SyncDialog.js — dialogue « Synchronisation » : dépôt et jeton, test, connexion, reprise, déconnexion, copie de sécurité.
// Entrées : state.sync (publié par le store, jamais le jeton) ; `normalizeRepo` et `cleanToken` de src/sync/params.js (la même règle que `connectSync`).
// Sorties : appels à testSync, connectSync, syncNow, disconnectSync et restoreSyncCopy du store, ouverture du dialogue « Historique » (pushDialog) ; le jeton saisi n'est jamais réaffiché ni gardé après l'envoi.

import { computed, nextTick, reactive, ref } from '../../vue.js';
import * as S from '../../store.js';
import { cleanToken, normalizeRepo } from '../../sync/params.js';
import Modal from '../common/Modal.js';
import { dateTimeText, describe, testResultText } from './labels.js';

const README_URL = 'https://github.com/herbeth1u/NutriCible#synchronisation-entre-appareils';
const two = (n) => String(n).padStart(2, '0');

export default {
  components: { Modal },
  emits: ['close'],
  setup(_, { emit }) {
    const sync = S.state.sync;
    const f = reactive({ repo: sync.repo, token: '' });
    const r = reactive({ busy: '', test: null, error: '', note: '', confirmRestore: false });
    const info = computed(() => describe(sync.status, { now: Date.now(), lastSyncAt: sync.lastSyncAt }));
    const name = computed(() => normalizeRepo(f.repo));
    const repoError = computed(() => (f.repo.trim() !== '' && !name.value ? 'Dépôt invalide : saisis « propriétaire/nom-du-dépôt ».' : ''));
    const sameRepo = computed(() => sync.repo !== '' && name.value === sync.repo); // un jeton est déjà enregistré pour ce dépôt
    const valid = computed(() => !!name.value && (cleanToken(f.token) !== '' || sameRepo.value));
    const retryText = computed(() => (Number.isFinite(sync.retryAt) && ['error', 'offline'].includes(sync.status) ? `Prochaine tentative à ${two(new Date(sync.retryAt).getHours())}:${two(new Date(sync.retryAt).getMinutes())}.` : ''));

    const onToken = (e) => { f.token = cleanToken(e.target.value); e.target.value = f.token; r.test = null; r.error = ''; r.note = ''; };
    const onRepo = () => { r.test = null; r.error = ''; r.note = ''; };
    const repoField = ref(null);
    // Un bouton qui disparaît (« Se déconnecter », « Reprendre »…) emporte le focus avec lui : sans cela, Échap n'atteindrait plus la boîte ; le focus revient alors au champ du dépôt.
    const keepFocus = () => nextTick(() => { const box = repoField.value?.closest('.modal'); if (box && !box.contains(globalThis.document.activeElement)) repoField.value.focus(); });
    const cancelBtn = ref(null);
    const askRestore = () => { r.confirmRestore = true; nextTick(() => cancelBtn.value?.focus()); }; // le focus va au choix sûr : « Annuler »
    const cancelRestore = () => { r.confirmRestore = false; keepFocus(); };
    const run = async (kind, job) => {
      if (r.busy) return; // une seule action à la fois ; les boutons ne sont pas désactivés pendant l'attente (un bouton désactivé perd le focus)
      r.busy = kind;
      try { await job(); } finally { r.busy = ''; keepFocus(); }
    };
    const test = () => run('test', async () => { r.error = ''; r.note = ''; r.test = await S.testSync({ repo: f.repo, token: f.token }); });
    const connect = () => run('connect', async () => {
      r.test = null; r.note = '';
      const res = await S.connectSync({ repo: f.repo, token: f.token });
      r.error = res.ok ? (res.pending?.message ?? '') : res.message;
      if (res.ok) { f.token = ''; f.repo = name.value ?? f.repo; r.note = 'Paramètres enregistrés dans ce navigateur.'; }
    });
    const resume = () => run('resume', async () => { r.test = null; r.note = ''; const res = await S.connectSync({ repo: sync.repo, token: '' }); r.error = res.ok ? (res.pending?.message ?? '') : res.message; });
    const retry = () => run('retry', async () => { r.error = ''; await S.syncNow(); });
    const disconnect = () => run('disconnect', async () => { r.test = null; r.note = ''; const res = S.disconnectSync(); r.error = res.ok ? '' : res.message; f.token = ''; });
    const history = () => S.pushDialog('history'); // la fermeture de l'historique revient à ce dialogue
    const restore = () => run('restore', async () => { r.confirmRestore = false; const res = await S.restoreSyncCopy(); r.error = res.ok ? '' : res.message; });
    return { tokenSaved: 'Jeton enregistré : saisis-en un nouveau pour le remplacer', sync, f, r, info, repoField, cancelBtn, askRestore, cancelRestore, name, repoError, sameRepo, valid, retryText, onToken, onRepo, test, connect, resume, retry, disconnect, history, hasHistory: () => S.historyAvailable().reason !== 'unsupported', restore, copyDate: computed(() => dateTimeText(sync.copyAt)), testText: computed(() => testResultText(r.test)), readme: README_URL, reload: () => globalThis.location.reload(), close: () => emit('close') };
  },
  template: `
    <modal title="Synchronisation" @close="$emit('close')">
      <section aria-labelledby="sync-status-title">
        <h3 id="sync-status-title" class="sr-only">État</h3>
        <p class="sync-status" :class="'sync-' + info.tone"><span class="sync-glyph" aria-hidden="true">{{ info.icon }}<sup v-if="info.badge">{{ info.badge }}</sup></span> {{ info.label }}</p>
        <p v-if="sync.status === 'error' && sync.error" class="errors" role="alert">{{ sync.error }}</p>
        <p v-if="retryText" class="muted small">{{ retryText }}</p>
        <div v-if="sync.status === 'blocked'" class="notice warn" role="alert">
          <p><b>Mise à jour requise.</b> Un autre appareil utilise une version plus récente de NutriCible : aucune donnée n'est envoyée tant que cette appli n'est pas à jour.</p>
          <button type="button" class="btn primary" @click="reload">Recharger l'appli</button>
        </div>
        <div v-if="sync.interrupted" class="notice warn" role="alert">
          <p><b>Connexion interrompue.</b> La page a été fermée pendant la première connexion : elle reprend avec le dépôt enregistré, et la copie de sécurité d'origine est gardée.</p>
          <button type="button" class="btn primary" @click="resume">Reprendre</button>
        </div>
        <p v-if="sync.otherTab" class="notice info" role="status">La synchronisation est active dans un autre onglet : ferme-le pour synchroniser ici.</p>
      </section>

      <form class="form sync-form" @submit.prevent="connect" autocomplete="off">
        <label>Dépôt GitHub privé
          <input type="text" ref="repoField" v-model="f.repo" @input="onRepo" placeholder="propriétaire/nom-du-dépôt" autocomplete="off" autocapitalize="off" spellcheck="false" :aria-invalid="repoError ? 'true' : 'false'" aria-describedby="sync-repo-error">
        </label>
        <p id="sync-repo-error" class="errors" role="alert">{{ repoError }}</p>
        <label>Jeton d'accès
          <input type="password" :value="f.token" @input="onToken" :placeholder="sameRepo ? tokenSaved : 'Jeton à permissions fines'" :title="sameRepo ? tokenSaved : null" autocomplete="off" spellcheck="false">
        </label>
        <div class="sync-actions">
          <button type="button" class="btn" :disabled="!valid" @click="test">Tester la connexion</button>
          <button type="submit" class="btn primary" :disabled="!valid">Enregistrer et synchroniser</button>
          <button v-if="sync.status === 'error'" type="button" class="btn" @click="retry">Réessayer</button>
        </div>
        <p v-if="r.busy === 'test' || r.busy === 'connect' || r.busy === 'resume'" class="muted" role="status">Connexion en cours…</p>
        <p v-if="r.test" :class="r.test.ok ? 'notice' : 'errors'" :role="r.test.ok ? 'status' : 'alert'">{{ testText }}</p>
        <p v-if="r.error" class="errors" role="alert">{{ r.error }}</p>
        <p v-if="r.note" class="notice" role="status">{{ r.note }}</p>
      </form>

      <section v-if="sync.repo && hasHistory()" class="sync-history">
        <button type="button" class="btn" @click="history">Historique…</button>
        <span class="muted small">Retrouve une version précédente de tes données et restaure ce que tu veux.</span>
      </section>

      <section v-if="sync.repo" class="sync-danger">
        <button type="button" class="btn danger" @click="disconnect">Se déconnecter</button>
        <span class="muted small">Supprime le jeton de ce navigateur ; tes données restent sur cet appareil.</span>
      </section>

      <section v-if="sync.hasCopy" class="sync-copy">
        <button v-if="!r.confirmRestore" type="button" class="btn" @click="askRestore">Restaurer la copie de sécurité<template v-if="copyDate"> du {{ copyDate }}</template></button>
        <div v-else class="notice warn" role="alert">
          <p>Cette action remplace les données de tous tes appareils.</p>
          <div class="sync-actions">
            <button type="button" class="btn danger" @click="restore">Oui, restaurer la copie</button>
            <button type="button" class="btn" ref="cancelBtn" @click="cancelRestore">Annuler</button>
          </div>
        </div>
      </section>

      <section class="help">
        <h3>Configurer</h3>
        <ol>
          <li>Crée un dépôt GitHub <b>privé</b>, initialisé avec un README.</li>
          <li>Crée un jeton à permissions fines limité à ce seul dépôt (Contents : lecture et écriture).</li>
          <li>Colle ici le dépôt et le jeton.</li>
          <li>Teste la connexion, puis enregistre.</li>
        </ol>
        <p><a :href="readme" target="_blank" rel="noopener noreferrer">Procédure détaillée dans le README</a></p>
      </section>

      <section class="muted small">
        <p v-if="sync.deviceId">Identifiant de cet appareil : <code>{{ sync.deviceId }}</code></p>
        <p>Le jeton reste dans ce navigateur : il n'est envoyé qu'à GitHub et n'est jamais inclus dans les données synchronisées.</p>
      </section>
      <template #footer><button type="button" class="btn" @click="close">Fermer</button></template>
    </modal>`,
};
