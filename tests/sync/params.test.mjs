// tests/sync/params.test.mjs — nettoyage des deux champs de connexion (étape 1 de la connexion) : le dépôt « propriétaire/nom » et le jeton, fonctions pures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRepo, cleanToken } from '../../src/sync/params.js';

test('normalizeRepo : « propriétaire/nom » tel quel, espaces autour retirés', () => {
  assert.equal(normalizeRepo('octo/prive'), 'octo/prive');
  assert.equal(normalizeRepo('  octo/prive \n'), 'octo/prive');
  assert.equal(normalizeRepo('Octo-1/mon.depot_2'), 'Octo-1/mon.depot_2');
});

test('normalizeRepo : une adresse GitHub est réduite à « propriétaire/nom » (.git, chemin, requête, ancre)', () => {
  for (const url of ['https://github.com/octo/prive', 'https://github.com/octo/prive.git', 'http://github.com/octo/prive/', 'https://www.github.com/octo/prive/tree/main/src', 'github.com/octo/prive?tab=readme#top']) {
    assert.equal(normalizeRepo(url), 'octo/prive', url);
  }
});

test('normalizeRepo : tout le reste est refusé (null)', () => {
  for (const bad of ['', '   ', null, undefined, 42, 'octo', 'octo/', '/prive', 'octo/prive/extra', 'oc to/prive', 'octo/pri ve', 'octo/pri*ve', 'https://gitlab.com/octo/prive', 'https://github.com/octo', 'octo\\prive']) {
    assert.equal(normalizeRepo(bad), null, String(bad));
  }
});

test('cleanToken : retire tous les blancs (collage avec saut de ligne ou espaces) ; pas de texte → chaîne vide', () => {
  assert.equal(cleanToken('  ghp_abc123 \n'), 'ghp_abc123');
  assert.equal(cleanToken('ghp_ab c1\t23'), 'ghp_abc123');
  assert.equal(cleanToken(''), '');
  assert.equal(cleanToken(null), '');
  assert.equal(cleanToken(undefined), '');
});
