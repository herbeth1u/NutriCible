// tests/sync/ui-labels.test.mjs — libellés de l'indicateur et du dialogue de synchronisation (§ 7.1 et 7.2, lot 6) : les sept états, l'heure relative, l'annonceur, les textes du test de connexion.
import test from 'node:test';
import assert from 'node:assert/strict';
import { STATES, createAnnouncer, dateTimeText, describe, relativeTime, syncedText, testResultText } from '../../src/components/sync/labels.js';

const STATUSES = ['off', 'idle', 'syncing', 'pending', 'offline', 'error', 'blocked'];
const NOW = new Date(2026, 11, 6, 14, 30).getTime(); // heure locale : les dates jj/mm se lisent comme l'indicateur les affiche
const ago = (ms) => NOW - ms;
const S = 1000;
const MIN = 60 * S;
const H = 60 * MIN;

test('les sept états du § 7.1 : icône, libellé court, texte complet et teinte', () => {
  assert.deepEqual(Object.keys(STATES), STATUSES);
  const expected = {
    off: ['☁', '', 'Synchro off', 'Synchronisation désactivée. Touche pour la configurer.', 'neutral'],
    idle: ['✓', '', 'Synchronisé', 'Synchronisé', 'green'],
    syncing: ['⟳', '', 'Synchronisation…', 'Synchronisation en cours', 'neutral'],
    pending: ['⟳', '', 'À envoyer', "Modifications en attente d'envoi", 'yellow'],
    offline: ['☁', '✕', 'Hors ligne', 'Hors ligne : les modifications seront envoyées au retour du réseau', 'yellow'],
    error: ['⚠', '', 'Erreur synchro', 'Erreur de synchronisation : touche pour voir le détail', 'red'],
    blocked: ['⚠', '', 'Mise à jour requise', "Un autre appareil utilise une version plus récente : mets l'appli à jour", 'red'],
  };
  for (const status of STATUSES) {
    const d = describe(status);
    assert.deepEqual([d.icon, d.badge, d.short, d.label, d.tone], expected[status], status);
    assert.equal(d.className, `sync-${expected[status][4]}`, `classe de ${status}`);
    assert.equal(d.status, status);
  }
});

test('seul `syncing` tourne ; `aria-label` et `title` portent le texte complet (jamais le libellé court seul)', () => {
  assert.deepEqual(STATUSES.filter((s) => describe(s).spin), ['syncing']);
  for (const status of STATUSES) assert.ok(describe(status, { now: NOW, lastSyncAt: ago(5 * MIN) }).label.length > describe(status).short.length - 1, status);
});

test('un état inconnu se lit comme « off »', () => {
  assert.equal(describe('inconnu').status, 'off');
  assert.equal(describe(undefined).label, STATES.off.label);
});

test('idle : « Synchronisé il y a N min » avec l\'heure de la dernière synchronisation ; sans heure, « Synchronisé »', () => {
  assert.equal(describe('idle', { now: NOW, lastSyncAt: ago(5 * MIN) }).label, 'Synchronisé il y a 5 min');
  assert.equal(describe('idle', { now: NOW, lastSyncAt: ago(10 * S) }).label, "Synchronisé à l'instant");
  assert.equal(describe('idle', { now: NOW, lastSyncAt: null }).label, 'Synchronisé');
  assert.equal(describe('idle').label, 'Synchronisé');
  assert.equal(describe('idle', { now: NOW, lastSyncAt: ago(30 * H) }).label, 'Synchronisé le 05/12');
  assert.equal(syncedText(NOW, ago(2 * H)), 'Synchronisé il y a 2 h');
});

test('relativeTime : bornes à 59 s, 60 s, 59 min, 60 min, 23 h 59 et 24 h', () => {
  assert.equal(relativeTime(NOW, ago(0)), "à l'instant");
  assert.equal(relativeTime(NOW, ago(59 * S)), "à l'instant");
  assert.equal(relativeTime(NOW, ago(59 * S + 999)), "à l'instant");
  assert.equal(relativeTime(NOW, ago(60 * S)), 'il y a 1 min');
  assert.equal(relativeTime(NOW, ago(59 * MIN)), 'il y a 59 min');
  assert.equal(relativeTime(NOW, ago(59 * MIN + 59 * S)), 'il y a 59 min');
  assert.equal(relativeTime(NOW, ago(60 * MIN)), 'il y a 1 h');
  assert.equal(relativeTime(NOW, ago(23 * H + 59 * MIN)), 'il y a 23 h');
  assert.equal(relativeTime(NOW, ago(24 * H)), '05/12');
  assert.equal(relativeTime(NOW, ago(40 * 24 * H)), '27/10');
});

test('relativeTime : une date dans le futur (horloge en avance) se lit « à l\'instant » ; la date jj/mm garde deux chiffres', () => {
  assert.equal(relativeTime(NOW, NOW + 5 * MIN), "à l'instant");
  assert.equal(relativeTime(new Date(2026, 5, 20, 8, 0).getTime(), new Date(2026, 0, 3, 9, 0).getTime()), '03/01');
});

test('annonceur : seuls error, blocked, offline et le retour à idle après une erreur sont annoncés (pas chaque cycle)', () => {
  const say = createAnnouncer();
  const run = (...seq) => seq.map(say);
  assert.deepEqual(run('off', 'syncing', 'idle', 'pending', 'syncing', 'idle'), ['', '', '', '', '', ''], 'cycles ordinaires : silence');
  assert.deepEqual(run('syncing', 'error'), ['', STATES.error.label]);
  assert.deepEqual(run('error'), [''], 'même état : pas de réannonce');
  assert.deepEqual(run('syncing', 'idle'), ['', 'Synchronisé'], 'retour à idle après une erreur');
  assert.deepEqual(run('pending', 'syncing', 'idle'), ['', '', ''], 'et une seule fois');
  assert.deepEqual(run('offline'), [STATES.offline.label]);
  assert.deepEqual(run('syncing', 'idle'), ['', ''], 'le retour en ligne n\'est pas annoncé (§ 7.1 : seulement après une erreur)');
  assert.deepEqual(run('blocked'), [STATES.blocked.label]);
});

test('annonceur : une erreur passée par « syncing » puis reprise annonce le retour une seule fois ; la déconnexion remet à zéro', () => {
  const say = createAnnouncer();
  assert.equal(say('error'), STATES.error.label);
  assert.equal(say('syncing'), '');
  assert.equal(say('error'), STATES.error.label, 'nouvelle erreur après une tentative : annoncée');
  assert.equal(say('off'), '');
  assert.equal(say('idle'), '', 'déconnecté puis reconnecté : pas de « retour » à annoncer');
});

test('testResultText : réussite avec éléments, fichier absent, singulier, échec', () => {
  assert.equal(testResultText({ ok: true, empty: false, count: 12 }), 'Connexion réussie : dépôt privé, 12 éléments distants.');
  assert.equal(testResultText({ ok: true, empty: false, count: 1 }), 'Connexion réussie : dépôt privé, 1 élément distant.');
  assert.equal(testResultText({ ok: true, empty: true, count: 0 }), 'Connexion réussie : dépôt privé, fichier distant absent : il sera créé.');
  assert.equal(testResultText({ ok: false, kind: 'auth', message: "Jeton refusé ou sans droit d'écriture sur ce dépôt." }), "Jeton refusé ou sans droit d'écriture sur ce dépôt.");
  assert.equal(testResultText(null), '');
});

test('dateTimeText : jj/mm/aaaa hh:mm en heure locale, vide si la date est inconnue', () => {
  assert.equal(dateTimeText(new Date(2026, 0, 5, 9, 7).getTime()), '05/01/2026 09:07');
  assert.equal(dateTimeText(null), '');
  assert.equal(dateTimeText(NaN), '');
});
