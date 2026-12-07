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
}
