// tests/sync/history-labels.test.mjs — textes de l'écran « Historique » : ligne d'une version, accessibilité, états, cases cochées d'office, pagination sans doublon.
import test from 'node:test';
import assert from 'node:assert/strict';
import { commitMessage } from '../../src/sync/history.js';
import { BULLETS_MAX, EMPTY, FOLD_AFTER, UNAVAILABLE, checkedByDefault, differenceText, folded, listAnnouncement, mergeEntries, moreAnnouncement, restoreLabel, versionAriaLabel, versionLine } from '../../src/components/sync/history-labels.js';

const AT = new Date(2026, 11, 7, 20, 12).getTime(); // lundi 7 décembre 2026, heure locale
const ME = 'k3f9a0bz';
const sha = (n) => String(n).padStart(40, '0');
const entry = (n, message, at = AT) => ({ id: sha(n), at, message });
const message = (lines, device = ME) => `${commitMessage(lines)}\n\nAppareil : ${device}`;

test('ligne d\'une version : date locale, sujet, appareil et puces', () => {
  const line = versionLine(entry(1, message(['Planificateur : nouvelle semaine générée', 'Profil modifié'])), { deviceId: ME });
  assert.deepEqual(line, { id: sha(1), when: '07/12/2026 20:12', subject: 'Planificateur : nouvelle semaine générée (+1)', origin: 'cet appareil', bullets: ['Planificateur : nouvelle semaine générée', 'Profil modifié'], more: 0, legacy: false });
});

test('un autre appareil est signalé ; sans identifiant d\'appareil connu aussi', () => {
  const e = entry(1, message(['Profil modifié'], 'zzzzzzzz'));
  assert.equal(versionLine(e, { deviceId: ME }).origin, 'autre appareil');
  assert.equal(versionLine(e).origin, 'autre appareil');
});

test('plus de trois puces : trois puis « + N autres » avec N = puces − 3', () => {
  const lines = Array.from({ length: BULLETS_MAX + 4 }, (_, i) => `Repas perso ajouté : repas ${i}`);
  const line = versionLine(entry(1, message(lines)), { deviceId: ME });
  assert.equal(line.bullets.length, BULLETS_MAX);
  assert.equal(line.more, 4);
  assert.equal(versionLine(entry(2, message(lines.slice(0, 3))), { deviceId: ME }).more, 0);
});

test('message ancien « sync <appareil> » : ancienne version, aucune origine, jamais une erreur', () => {
  const line = versionLine(entry(1, `sync ${ME}`), { deviceId: ME });
  assert.equal(line.subject, 'Synchronisation (ancienne version)');
  assert.equal(line.origin, '');
  assert.deepEqual([line.bullets, line.more, line.legacy], [[], 0, true]);
  for (const bad of ['', undefined, null]) assert.equal(versionLine(entry(2, bad), { deviceId: ME }).legacy, true);
});

test('deux versions du même appareil à une minute d\'écart : deux lignes distinctes, chacune avec son libellé', () => {
  const a = entry(1, message(['Profil modifié']), AT);
  const b = entry(2, message(['Profil modifié']), AT + 60_000);
  assert.notEqual(versionLine(a).id, versionLine(b).id);
  assert.equal(versionAriaLabel(a), 'Voir et restaurer la version du lundi 7 décembre à 20:12');
  assert.equal(versionAriaLabel(b), 'Voir et restaurer la version du lundi 7 décembre à 20:13');
});

test('libellé d\'accessibilité : jour, mois et heure en français ; sans date, texte neutre', () => {
  assert.equal(versionAriaLabel({ at: new Date(2026, 0, 1, 9, 5).getTime() }), 'Voir et restaurer la version du jeudi 1 janvier à 09:05');
  assert.equal(versionAriaLabel({ at: new Date(2026, 7, 9, 0, 0).getTime() }), 'Voir et restaurer la version du dimanche 9 août à 00:00');
  assert.equal(versionAriaLabel({}), 'Voir et restaurer cette version');
});

test('états sans liste : les trois raisons de historyAvailable ont leur texte', () => {
  assert.deepEqual(Object.keys(UNAVAILABLE), ['off', 'otherTab', 'unsupported']);
  assert.equal(UNAVAILABLE.off, "L'historique vient du dépôt privé de synchronisation. Configure la synchronisation pour le retrouver.");
  assert.equal(UNAVAILABLE.otherTab, "Un autre onglet synchronise : ouvre l'historique dans cet onglet.");
  assert.equal(UNAVAILABLE.unsupported, "Ce mode de synchronisation n'a pas d'historique.");
  assert.equal(EMPTY, "Aucune version pour l'instant : l'historique commence au prochain envoi.");
});

test('cases cochées d\'office : seulement la catégorie de focus, et seulement si elle diffère', () => {
  const cats = [{ id: 'plan', differs: true }, { id: 'week', differs: false }, { id: 'day', differs: true }];
  assert.deepEqual(checkedByDefault(cats, 'plan'), ['plan']);
  assert.deepEqual(checkedByDefault(cats, 'week'), []); // planning identique : aucune case cochée
  assert.deepEqual(checkedByDefault(cats, undefined), []);
  assert.deepEqual(checkedByDefault(cats, 'inconnue'), []);
  assert.deepEqual(checkedByDefault([], 'plan'), []);
});

test('textes du panneau : différences au pluriel, bouton de restauration avec le nombre de cases', () => {
  assert.deepEqual([differenceText(1), differenceText(2)], ['1 différence', '2 différences']);
  assert.deepEqual([restoreLabel(0), restoreLabel(3)], ['Restaurer la sélection (0)', 'Restaurer la sélection (3)']);
});

test('repli des lignes d\'une catégorie après cinq lignes', () => {
  const lines = (n) => Array.from({ length: n }, (_, i) => ({ key: `meal/${i}`, text: `ligne ${i}` }));
  assert.deepEqual(folded(lines(FOLD_AFTER)), { shown: lines(FOLD_AFTER), hidden: 0 });
  const six = folded(lines(FOLD_AFTER + 1));
  assert.equal(six.shown.length, FOLD_AFTER);
  assert.equal(six.hidden, 1);
  assert.equal(folded(lines(FOLD_AFTER + 1), true).shown.length, FOLD_AFTER + 1);
  assert.equal(folded(lines(FOLD_AFTER + 1), true).hidden, 0);
});

test('page suivante : ajoutée sous les lignes affichées, dans l\'ordre reçu, sans doublon', () => {
  const first = Array.from({ length: 50 }, (_, i) => entry(100 - i, `sync ${ME}`));
  const next = [first[49], ...Array.from({ length: 10 }, (_, i) => entry(50 - i, `sync ${ME}`))]; // un envoi a décalé la page : un doublon
  const all = mergeEntries(first, next);
  assert.equal(all.length, 60);
  assert.equal(new Set(all.map((e) => e.id)).size, 60);
  assert.deepEqual(all.slice(0, 50), first);
  assert.deepEqual(mergeEntries([], first), first);
});

test('annonce du lecteur d\'écran après chargement', () => {
  assert.equal(listAnnouncement(0, false), EMPTY);
  assert.equal(listAnnouncement(1, false), 'Historique chargé : 1 version.');
  assert.equal(listAnnouncement(50, true), "Historique chargé : 50 versions, il y en a d'autres.");
});

test('annonce après « Voir plus » : singulier, pluriel, page déjà connue', () => {
  assert.equal(moreAnnouncement(1), '1 version de plus affichée.');
  assert.equal(moreAnnouncement(10), '10 versions de plus affichées.');
  assert.equal(moreAnnouncement(0), 'Aucune version de plus.');
});
