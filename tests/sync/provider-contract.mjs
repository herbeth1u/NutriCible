// tests/sync/provider-contract.mjs — suite de contrat des fournisseurs de synchronisation : tout fournisseur doit la passer (ce fichier n'est pas un test).
// Usage : `runProviderContract('nom', ({ isPrivate }) => fournisseur)` ; la fabrique renvoie un fournisseur neuf, sur un distant vide.
import test from 'node:test';
import assert from 'node:assert/strict';

const TEXT = '{\n"app": "nutricible",\n"records": {}\n}\n';

export const CONTRACT_CASES = [];
const it = (title, run) => CONTRACT_CASES.push({ title, run });

/** Enregistre un test par cas du contrat pour le fournisseur `name`. */
export function runProviderContract(name, makeProvider) {
  for (const { title, run } of CONTRACT_CASES) test(`contrat ${name} : ${title}`, () => run(makeProvider));
}

/** Écrit `texts` à la suite (un envoi chacun, message `Envoi <n>`) et renvoie la dernière révision. */
async function pushAll(p, texts) {
  let rev = null;
  for (const [i, text] of texts.entries()) ({ rev } = await p.push(text, rev, { message: `Envoi ${i + 1}\n\n- ligne ${i + 1}` }));
  return rev;
}
const SHA = /^[0-9a-f]{40}$/;

// Le cahier des charges : un cas par comportement de l'interface.
{
  it('interface : id, check, pull, push', (make) => {
    const p = make({ isPrivate: true });
    assert.equal(typeof p.id, 'string');
    for (const m of ['check', 'pull', 'push']) assert.equal(typeof p[m], 'function', m);
  });

  it('check : dépôt privé ou public', async (make) => {
    assert.deepEqual(await make({ isPrivate: true }).check(), { ok: true, isPrivate: true });
    assert.deepEqual(await make({ isPrivate: false }).check(), { ok: true, isPrivate: false });
  });

  it('lecture d\'un fichier absent : empty, avec ou sans révision', async (make) => {
    const p = make({ isPrivate: true });
    assert.deepEqual(await p.pull(null), { status: 'empty' });
    assert.deepEqual(await p.pull(undefined), { status: 'empty' });
  });

  it('écriture initiale puis relecture : le texte revient à l\'identique', async (make) => {
    const p = make({ isPrivate: true });
    const { rev } = await p.push(TEXT, null);
    assert.ok(rev && typeof rev === 'object', 'push renvoie une révision');
    const read = await p.pull(null);
    assert.equal(read.status, 'ok');
    assert.equal(read.text, TEXT);
    assert.ok(read.rev, 'pull renvoie une révision');
  });

  it('unchanged : relecture avec la révision à jour', async (make) => {
    const p = make({ isPrivate: true });
    await p.push(TEXT, null);
    const first = await p.pull(null);
    assert.deepEqual(await p.pull(first.rev), { status: 'unchanged' });
  });

  it('mise à jour avec la révision de la lecture, puis lecture de la nouvelle version', async (make) => {
    const p = make({ isPrivate: true });
    await p.push(TEXT, null);
    const first = await p.pull(null);
    const { rev } = await p.push(`${TEXT}\n`, first.rev);
    const stale = await p.pull(first.rev);
    assert.equal(stale.status, 'ok');
    assert.equal(stale.text, `${TEXT}\n`);
    assert.deepEqual(await p.pull(stale.rev), { status: 'unchanged' });
    assert.ok(rev);
  });

  it('push avec message (et keepalive) : réussit et renvoie une révision', async (make) => {
    const p = make({ isPrivate: true });
    const message = 'Planificateur : semaine générée (+1)\n\n- Planificateur : semaine générée\n- Profil modifié';
    const { rev } = await p.push(TEXT, null, { message });
    assert.ok(rev && typeof rev === 'object', 'push renvoie une révision');
    const next = await p.push(`${TEXT}\n`, rev, { keepalive: true, message });
    assert.ok(next.rev && typeof next.rev === 'object');
    assert.equal((await p.pull(null)).text, `${TEXT}\n`);
  });

  it('conflict : écriture sur une révision périmée', async (make) => {
    const p = make({ isPrivate: true });
    await p.push(TEXT, null);
    const first = await p.pull(null);
    await p.push('v2', first.rev); // un autre appareil écrit avant nous
    await assert.rejects(p.push('v3', first.rev), (e) => e.name === 'SyncError' && e.kind === 'conflict');
    assert.equal((await p.pull(null)).text, 'v2', 'le conflit ne modifie rien');
  });

  it('conflict : création sur un fichier qui existe déjà (sans révision)', async (make) => {
    const p = make({ isPrivate: true });
    await p.push(TEXT, null);
    await assert.rejects(p.push('autre', null), (e) => e.name === 'SyncError' && e.kind === 'conflict');
  });

  it('texte UTF-8 : accents, guillemets français, emoji, sauts de ligne', async (make) => {
    const p = make({ isPrivate: true });
    const text = 'Pâtes à la crème « fraîche » 🥗 — œuf, café\n\tligne 2\n';
    await p.push(text, null);
    assert.equal((await p.pull(null)).text, text);
  });

  // Capacité facultative « historique » : exécutée seulement si le fournisseur la déclare (les deux méthodes ensemble).
  const withHistory = (title, run) => it(`historique : ${title}`, async (make) => {
    const p = make({ isPrivate: true });
    assert.equal(typeof p.history === 'function', typeof p.readVersion === 'function', 'history et readVersion vont ensemble');
    if (typeof p.history === 'function') await run(p);
  });

  withHistory('aucune version : liste vide', async (p) => {
    assert.deepEqual(await p.history({ page: 1 }), { entries: [], hasMore: false });
  });

  withHistory('les versions, de la plus récente à la plus ancienne, avec leur message', async (p) => {
    await pushAll(p, ['v1', 'v2', 'v3']);
    const { entries, hasMore } = await p.history({ page: 1 });
    assert.equal(entries.length, 3);
    assert.equal(hasMore, false);
    assert.deepEqual(entries.map((e) => e.message.split('\n')[0]), ['Envoi 3', 'Envoi 2', 'Envoi 1']);
    for (const e of entries) { assert.match(e.id, SHA); assert.ok(Number.isFinite(e.at)); }
    assert.ok(entries[0].at >= entries[1].at && entries[1].at >= entries[2].at, 'dates décroissantes');
    assert.equal(new Set(entries.map((e) => e.id)).size, 3, 'un identifiant par version');
  });

  withHistory('lecture d\'une version : le texte écrit par ce commit', async (p) => {
    await pushAll(p, ['v1', 'v2', 'v3']);
    const { entries } = await p.history({ page: 1 });
    assert.deepEqual(await p.readVersion(entries[2].id), { text: 'v1' });
    assert.deepEqual(await p.readVersion(entries[0].id), { text: 'v3' });
    assert.equal((await p.pull(null)).text, 'v3', 'lire une version ne change pas le fichier courant');
  });

  withHistory('pagination : page pleine puis page partielle', async (p) => {
    await pushAll(p, ['v1', 'v2', 'v3']);
    const first = await p.history({ page: 1, perPage: 2 });
    assert.equal(first.entries.length, 2);
    assert.equal(first.hasMore, true);
    const second = await p.history({ page: 2, perPage: 2 });
    assert.equal(second.entries.length, 1);
    assert.equal(second.hasMore, false);
    assert.deepEqual((await p.history({ page: 3, perPage: 2 })).entries, []);
  });

  withHistory('arguments invalides : TypeError', async (p) => {
    for (const args of [{ page: 0 }, { page: 1.5 }, { page: '1' }, { page: 1, perPage: 0 }, { page: 1, perPage: 101 }]) await assert.rejects(p.history(args), TypeError, JSON.stringify(args));
    for (const id of ['xyz', 'a'.repeat(39), 'a'.repeat(41), 'A'.repeat(40), '', null, 12]) await assert.rejects(p.readVersion(id), TypeError, String(id));
  });

  withHistory('version inconnue : notfound', async (p) => {
    await pushAll(p, ['v1']);
    await assert.rejects(p.readVersion('f'.repeat(40)), (e) => e.name === 'SyncError' && e.kind === 'notfound');
  });
}
