// tests/sync/commit-message.test.mjs — message de commit parlant à l'envoi : calculé par le moteur sur le fichier lu et le fichier à écrire, complété par le fournisseur GitHub (ligne « Appareil »).
import test from 'node:test';
import assert from 'node:assert/strict';
import { upgradeWith } from '../../src/store/sync-remote.js';
import { formatT } from '../../src/sync/hlc.js';
import { createGithubProvider } from '../../src/sync/providers/github.js';
import { FICTIVE } from '../helpers.mjs';
import { calls, createDevice, mealCopy, remoteText } from './engine-helpers.mjs';
import { createFakeGithub } from './fake-github.mjs';
import { fictiveUser } from './fixtures.mjs';
import { remoteOf } from './upgrade-fixtures.mjs';

const base = () => fictiveUser(3, 2);
const addMeals = (d, ids) => { d.port.edit((u) => { for (const id of ids) u.meals.push(mealCopy(u, id, `Repas ${id}`)); }); d.engine.notifyChange(); };
const started = async (opts = {}) => { const d = createDevice({ user: base(), ...opts }); d.engine.start(); await d.timers.advance(10_000); return d; };

test('premier envoi (distant vide) : sujet « Premier envoi des données », aucune puce', async () => {
  const d = await started();
  assert.deepEqual(d.inner.messages, ['Premier envoi des données']);
});

test('deux clés modifiées : le texte de la première, (+1), deux puces', async () => {
  const d = await started();
  addMeals(d, ['x1', 'x2']);
  await d.timers.advance(10_000);
  assert.equal(d.inner.messages.at(-1), 'Repas perso ajouté : Repas x1 (+1)\n\n- Repas perso ajouté : Repas x1\n- Repas perso ajouté : Repas x2');
});

test('conflit puis reprise : le message de l\'envoi réussi décrit la différence avec le fichier relu', async () => {
  const d = await started();
  const records = JSON.parse(d.inner.remote().text).records;
  const other = { ...d.port.snapshot().meals[0], id: 'repas-autre', name: 'Venu d\'un autre appareil' };
  const raced = remoteText({ ...records, 'meal/repas-autre': { t: formatT(d.timers.now() + 500, 0, 'bbbbbbbb'), v: other } });
  const push = d.inner.push;
  let once = false;
  d.inner.push = async (...args) => { if (!once) { once = true; d.inner.writeRemote(raced); } return push(...args); };
  d.port.edit((u) => { u.meals[0].name = 'Modifié ici'; });
  d.engine.notifyChange();
  await d.timers.advance(10_000);
  assert.equal(calls(d, 'push').length, 3, 'initial, conflit, nouvel envoi');
  assert.equal(d.inner.messages.length, 2, 'le conflit n\'écrit aucun commit');
  assert.equal(d.inner.messages.at(-1), 'Repas perso modifié : Modifié ici\n\n- Repas perso modifié : Modifié ici', 'le repas de l\'autre appareil est déjà dans le fichier relu');
});

test('mise à niveau du dépôt (rewrite) : « Migration du dépôt vers le format 8 », aucune puce', async () => {
  const d = createDevice({ user: base(), upgrade: upgradeWith });
  d.inner.writeRemote(remoteText(remoteOf(6), 6));
  d.engine.start();
  await d.timers.advance(10);
  assert.deepEqual(d.inner.messages, ['Migration du dépôt vers le format 8']);
});

test('envoi keepalive : le message est transmis ; au-delà de 60 000 octets, envoi ordinaire avec le même message', async () => {
  const small = await started();
  addMeals(small, ['k1']);
  small.env.pagehide();
  await small.timers.advance(1_100);
  const last = calls(small, 'push').at(-1).args[2];
  assert.deepEqual(last, { keepalive: true, message: 'Repas perso ajouté : Repas k1\n\n- Repas perso ajouté : Repas k1' });
  assert.equal(small.inner.messages.at(-1), last.message);
  const big = createDevice({ user: fictiveUser(150, 80) });
  big.engine.start();
  await big.timers.advance(10_000);
  assert.ok(big.inner.remote().text.length > 60_000);
  big.port.edit((u) => { u.meals[0] = { ...u.meals[0], name: 'Modifié à la fermeture' }; }); // objet remplacé : le port simulé rend l'état vivant (le store, lui, rend une copie)
  big.engine.notifyChange();
  big.env.pagehide();
  await big.timers.advance(1_100);
  assert.deepEqual(calls(big, 'push').at(-1).args[2], { message: 'Repas perso modifié : Modifié à la fermeture\n\n- Repas perso modifié : Modifié à la fermeture' });
});

test('25 changements : 20 puces au plus, la dernière « … et 6 autres changements »', async () => {
  const d = await started();
  addMeals(d, Array.from({ length: 25 }, (_, i) => `n${String(i).padStart(2, '0')}`));
  await d.timers.advance(10_000);
  const [subject, , ...bullets] = d.inner.messages.at(-1).split('\n');
  assert.equal(subject, 'Repas perso ajouté : Repas n00 (+24)');
  assert.equal(bullets.length, 20);
  assert.equal(bullets.at(-1), '- … et 6 autres changements');
});

test('modification du profil : message sans aucune valeur du profil', async () => {
  const d = await started();
  d.port.edit((u) => { u.profile = { ...u.profile, age: 31, heightCm: 181, weightKg: 76 }; });
  d.engine.notifyChange();
  await d.timers.advance(10_000);
  const message = d.inner.messages.at(-1);
  assert.equal(message, 'Profil modifié\n\n- Profil modifié');
  for (const value of [...Object.values(FICTIVE), 31, 181, 76].filter((v) => v !== null)) assert.ok(!message.includes(String(value)), String(value));
});

test('aucun changement à écrire : aucun envoi, donc aucun commit', async () => {
  const d = await started();
  const pushes = calls(d, 'push').length;
  await d.engine.syncNow();
  await d.timers.advance(10_000);
  assert.equal(calls(d, 'push').length, pushes);
  assert.equal(d.inner.messages.length, 1);
});

// ---- fournisseur GitHub : la ligne « Appareil » et le repli ----
const sent = async (label, ...options) => {
  const gh = createFakeGithub();
  await createGithubProvider(gh.conn, { fetch: gh.fetch, label }).push('{}\n', null, ...options);
  return gh.state.file.message;
};
const MESSAGE = 'Profil modifié (+1)\n\n- Profil modifié\n- Semaine type modifiée';

test('fournisseur : message suivi de la ligne « Appareil : <label> » ; sans label, pas de ligne', async () => {
  assert.equal(await sent('dev-1', { message: MESSAGE }), `${MESSAGE}\n\nAppareil : dev-1`);
  assert.equal(await sent(undefined, { message: MESSAGE }), MESSAGE);
});

test('fournisseur : sans message (ou vide) le message reste « sync <label> » (« sync » sans label)', async () => {
  for (const options of [[], [{}], [{ keepalive: true }], [{ message: '' }], [{ message: '  \n ' }], [{ message: 42 }]]) {
    assert.equal(await sent('dev-1', ...options), 'sync dev-1');
    assert.equal(await sent(undefined, ...options), 'sync');
  }
});

test('fournisseur : message nettoyé (blancs des bords retirés) et coupé à 4 000 caractères', async () => {
  assert.equal(await sent('dev-1', { message: `  \n${MESSAGE}\n  ` }), `${MESSAGE}\n\nAppareil : dev-1`);
  const long = `Sujet\n\n${'- ligne é🥗\n'.repeat(1000)}`;
  const body = (await sent('dev-1', { message: long })).split('\n\nAppareil : ')[0];
  assert.equal(Array.from(body).length, 4000);
  assert.ok(long.startsWith(body));
});
