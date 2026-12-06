// tests/sync/engine-upgrade.test.mjs — le moteur migre un dépôt resté dans un ancien format (§ 6.3) : réécriture au format courant, appareils restés en arrière bloqués, aucune écriture sans dépôt privé.
import test from 'node:test';
import assert from 'node:assert/strict';
import { upgradeWith } from '../../src/store/sync-remote.js';
import { parse } from '../../src/sync/file.js';
import { calls, createDevice, remoteText } from './engine-helpers.mjs';
import { fictiveUser } from './fixtures.mjs';
import { remoteOf } from './upgrade-fixtures.mjs';
import { stampedAt } from './connect-helpers.mjs';

const base = () => fictiveUser(2, 1);
const old = (d, format = 6) => d.inner.writeRemote(remoteText(remoteOf(format), format));
const file = (d) => parse(d.inner.remote().text, { dataFormat: 8 });
/** Dépôt d'un format ancien dont le contenu est exactement l'état local, plus récent : la fusion n'ajoute rien, seul le numéro de format doit changer. */
const sameContent = (d, format = 7) => d.inner.writeRemote(remoteText(stampedAt(d.port.snapshot(), 4_000_000_000_000, 'bbbbbbbb'), format));
const meals = (d) => d.port.snapshot().meals.map((m) => m.id);

test('dépôt d\'un format plus ancien : migré en mémoire, fusionné, réécrit au format courant ; les données locales et distantes sont réunies', async () => {
  const d = createDevice({ user: base(), upgrade: upgradeWith });
  old(d, 4);
  d.engine.start();
  await d.timers.advance(10);
  assert.equal(d.engine.getStatus().status, 'idle');
  assert.equal(file(d).status, 'ok', 'le fichier est au format courant');
  assert.equal(calls(d, 'push').length, 1);
  assert.ok(meals(d).includes('perso-m1') && meals(d).includes('perso-m2'), 'repas du dépôt récupérés');
  assert.deepEqual(d.port.snapshot().meals.find((m) => m.id === 'perso-m1').items[0], ['riz-complet', 100], 'migration 4 → 5 appliquée (260 g cuit = 100 g cru)');
  assert.equal(Object.keys(file(d).records).filter((k) => k.startsWith('meal/')).length, 4, 'les repas locaux sont envoyés avec ceux du dépôt');
  assert.equal(d.port.snapshot().profile.longActiveKcal, undefined);
});

test('un appareil resté en ancien format passe en « blocked » après la mise à niveau : aucune écriture', async () => {
  const a = createDevice({ user: base(), upgrade: upgradeWith });
  old(a, 7);
  a.engine.start();
  await a.timers.advance(10);
  const text = a.inner.remote().text;
  const b = createDevice({ user: base(), inner: a.inner, timers: a.timers, deviceId: 'bbbbbbbb', dataFormat: 7 });
  b.engine.start();
  await b.timers.advance(10);
  assert.equal(b.engine.getStatus().status, 'blocked');
  assert.equal(calls(b, 'push').length, 0);
  assert.equal(a.inner.remote().text, text);
});

test('dépôt ancien dont le contenu est déjà à jour : réécrit quand même (le numéro de format change, pour bloquer les appareils en retard)', async () => {
  const d = createDevice({ user: base(), upgrade: upgradeWith });
  sameContent(d);
  d.engine.start();
  await d.timers.advance(10);
  assert.equal(calls(d, 'push').length, 1);
  assert.equal(file(d).status, 'ok');
  assert.equal(d.engine.getStatus().status, 'idle');
});

test('dépôt ancien et dépôt non vérifié privé : error « public », aucune écriture', async () => {
  const d = createDevice({ user: base(), upgrade: upgradeWith });
  old(d, 6);
  const before = d.inner.remote().text;
  d.net.isPrivate = false;
  d.engine.start();
  await d.timers.advance(10);
  assert.deepEqual([d.engine.getStatus().status, d.engine.getStatus().kind], ['error', 'public']);
  assert.equal(calls(d, 'push').length, 0);
  assert.equal(d.inner.remote().text, before);
});

test('envoi de la mise à niveau en échec : le cycle suivant le renvoie (le fichier distant n\'a pas changé, il est quand même réécrit)', async () => {
  const d = createDevice({ user: base(), upgrade: upgradeWith });
  sameContent(d, 6);
  d.inner.failNext('push', 'server');
  d.engine.start();
  await d.timers.advance(10);
  assert.equal(d.engine.getStatus().kind, 'server');
  assert.equal(file(d).status, 'upgrade', 'toujours l\'ancien format');
  await d.timers.advance(120_000);
  assert.equal(file(d).status, 'ok');
  assert.equal(d.engine.getStatus().status, 'idle');
});

test('deux appareils à jour sur un dépôt ancien : le second voit un conflit puis le fichier déjà migré, une seule mise à niveau, convergence', async () => {
  const a = createDevice({ user: base(), upgrade: upgradeWith });
  old(a, 5);
  const b = createDevice({ user: fictiveUser(1, 1, 9), inner: a.inner, timers: a.timers, deviceId: 'bbbbbbbb', upgrade: upgradeWith });
  a.engine.start(); b.engine.start();
  await a.timers.advance(120_000);
  assert.equal(file(a).status, 'ok');
  assert.deepEqual(meals(a), meals(b));
  assert.equal([a, b].map((d) => d.engine.getStatus().status).join(), 'idle,idle');
});

test('migration qui échoue : error « format », aucune écriture, le fichier distant n\'est pas touché', async () => {
  const d = createDevice({ user: base(), upgrade: () => () => { throw new Error('migration impossible'); } });
  old(d, 6);
  const before = d.inner.remote().text;
  d.engine.start();
  await d.timers.advance(10);
  assert.deepEqual([d.engine.getStatus().status, d.engine.getStatus().kind], ['error', 'format']);
  assert.equal(calls(d, 'push').length, 0);
  assert.equal(d.inner.remote().text, before);
});

test('sans fonction de mise à niveau : toujours error « upgrade » sans écriture (comportement du moteur nu)', async () => {
  const d = createDevice({ user: base() });
  old(d, 7);
  d.engine.start();
  await d.timers.advance(10);
  assert.deepEqual([d.engine.getStatus().status, d.engine.getStatus().kind], ['error', 'upgrade']);
  assert.equal(calls(d, 'push').length, 0);
});
