// tests/sync/codec.test.mjs — codec du fichier distant (§ 3.1) : identité en v1 ; ordre serialize → encode → envoi, lecture → decode → parse.
import test from 'node:test';
import assert from 'node:assert/strict';
import { identityCodec } from '../../src/sync/codec.js';
import { parse, serialize } from '../../src/sync/file.js';
import { A, live, t, dead, createMemoryProvider } from './helpers.mjs';

const FORMAT = 8;
const RECORDS = { 'meal/m1': live(t(100, 0, A), { id: 'm1', name: 'Pâtes « crème » 🥗' }), 'food/f1': dead(t(200, 1, A)) };
// Un codec de test qui change vraiment le texte (le futur chiffrement) : préfixe et inversion.
const reversing = { encode: (text) => `ENC:${[...text].reverse().join('')}`, decode: (text) => [...text.slice(4)].reverse().join('') };

test('codec identité : encode et decode rendent le texte tel quel, y compris vide et UTF-8', () => {
  for (const text of ['', 'abc', 'é « » 🥗\n\t', serialize(RECORDS, { dataFormat: FORMAT })]) {
    assert.equal(identityCodec.encode(text), text);
    assert.equal(identityCodec.decode(text), text);
    assert.equal(identityCodec.decode(identityCodec.encode(text)), text);
  }
  assert.ok(Object.isFrozen(identityCodec));
});

for (const [name, codec] of [['identité', identityCodec], ['inversion de test', reversing]]) {
  test(`ordre : serialize → encode → push, puis pull → decode → parse (${name})`, async () => {
    const remote = createMemoryProvider();
    const text = serialize(RECORDS, { dataFormat: FORMAT });
    const sent = codec.encode(text);
    await remote.push(sent, null);
    assert.equal(remote.remote().text, sent, 'le fournisseur reçoit le texte encodé');
    const read = await remote.pull(null);
    const decoded = codec.decode(read.text);
    assert.equal(decoded, text);
    assert.deepEqual(parse(decoded, { dataFormat: FORMAT }).records, RECORDS);
  });
}

test('ordre : sans decode, le texte encodé n\'est pas un fichier NutriCible (parse refuse) ; avec l\'identité, rien ne change', () => {
  const text = serialize(RECORDS, { dataFormat: FORMAT });
  assert.equal(parse(reversing.encode(text), { dataFormat: FORMAT }).status, 'invalid');
  assert.equal(parse(identityCodec.encode(text), { dataFormat: FORMAT }).status, 'ok');
});
