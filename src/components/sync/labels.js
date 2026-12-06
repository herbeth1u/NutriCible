// src/components/sync/labels.js — textes, icônes et classes de l'indicateur de synchronisation (§ 7.1) ; fonctions pures, sans DOM ni store.
// Entrées : un état du moteur (off, idle, syncing, pending, offline, error, blocked), l'heure courante et l'heure de la dernière synchronisation (ms).
// Sorties : STATES, relativeTime, syncedText, describe, createAnnouncer, testResultText, dateTimeText.

/** Tableau du § 7.1 : icône (et exposant éventuel), libellé court, texte complet (`aria-label` et `title`), teinte (variables CSS de tokens.css). */
export const STATES = Object.freeze({
  off: { icon: '☁', short: 'Synchro off', label: 'Synchronisation désactivée. Touche pour la configurer.', tone: 'neutral' },
  idle: { icon: '✓', short: 'Synchronisé', label: 'Synchronisé', tone: 'green' },
  syncing: { icon: '⟳', short: 'Synchronisation…', label: 'Synchronisation en cours', tone: 'neutral', spin: true },
  pending: { icon: '⟳', short: 'À envoyer', label: "Modifications en attente d'envoi", tone: 'yellow' },
  offline: { icon: '☁', badge: '✕', short: 'Hors ligne', label: 'Hors ligne : les modifications seront envoyées au retour du réseau', tone: 'yellow' },
  error: { icon: '⚠', short: 'Erreur synchro', label: 'Erreur de synchronisation : touche pour voir le détail', tone: 'red' },
  blocked: { icon: '⚠', short: 'Mise à jour requise', label: "Un autre appareil utilise une version plus récente : mets l'appli à jour", tone: 'red' },
});

const two = (n) => String(n).padStart(2, '0');

/** « à l'instant » (moins d'une minute), « il y a N min » (moins d'une heure), « il y a N h » (moins de 24 h), sinon la date `jj/mm` (heure locale). Une date future compte pour « à l'instant ». */
export function relativeTime(now, t) {
  const ms = Math.max(0, now - t);
  if (ms < 60_000) return "à l'instant";
  if (ms < 3_600_000) return `il y a ${Math.floor(ms / 60_000)} min`;
  if (ms < 86_400_000) return `il y a ${Math.floor(ms / 3_600_000)} h`;
  const d = new Date(t);
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}`;
}

/** Texte complet de l'état `idle` : « Synchronisé il y a 5 min », « Synchronisé le 05/12 » ; sans heure connue, « Synchronisé ». */
export function syncedText(now, lastSyncAt) {
  if (!Number.isFinite(now) || !Number.isFinite(lastSyncAt)) return STATES.idle.label;
  const when = relativeTime(now, lastSyncAt);
  return /^\d/.test(when) ? `${STATES.idle.label} le ${when}` : `${STATES.idle.label} ${when}`;
}

/** Tout ce que l'indicateur affiche pour un état : `{ status, icon, badge, short, label, tone, className, spin }` (un état inconnu se lit comme `off`). */
export function describe(status, { now = NaN, lastSyncAt = NaN } = {}) {
  const key = Object.hasOwn(STATES, status) ? status : 'off';
  const s = STATES[key];
  return { status: key, icon: s.icon, badge: s.badge ?? '', short: s.short, label: key === 'idle' ? syncedText(now, lastSyncAt) : s.label, tone: s.tone, className: `sync-${s.tone}`, spin: s.spin === true };
}

/**
 * Annonceur de la zone `role="status"` (§ 7.1) : appelé à chaque changement d'état, il renvoie le texte à annoncer ou ''.
 * Seuls comptent les passages vers `error`, `blocked` et `offline`, et le retour à `idle` après une erreur (pas chaque cycle).
 */
export function createAnnouncer() {
  let previous = null;
  let failed = false; // une erreur a été annoncée depuis le dernier retour à `idle`
  return (status) => {
    const was = previous;
    previous = status;
    if (status === was) return '';
    if (status === 'error' || status === 'blocked' || status === 'offline') {
      failed = failed || status === 'error';
      return STATES[status].label;
    }
    if (status === 'idle' && failed) { failed = false; return STATES.idle.label; }
    if (status === 'off') failed = false;
    return '';
  };
}

/** Résultat de « Tester la connexion » (§ 7.2) : `{ ok, empty, count }` ou `{ ok: false, message }` du store → texte affiché. */
export function testResultText(res) {
  if (!res?.ok) return res?.message ?? '';
  if (res.empty) return 'Connexion réussie : dépôt privé, fichier distant absent : il sera créé.';
  return `Connexion réussie : dépôt privé, ${res.count} élément${res.count > 1 ? 's' : ''} distant${res.count > 1 ? 's' : ''}.`;
}

/** `jj/mm/aaaa hh:mm` (heure locale) pour la copie de sécurité ; '' si la date est inconnue. */
export function dateTimeText(t) {
  if (!Number.isFinite(t)) return '';
  const d = new Date(t);
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`;
}
