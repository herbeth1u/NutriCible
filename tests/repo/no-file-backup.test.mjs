// tests/repo/no-file-backup.test.mjs — lots 7 et 8 : la sauvegarde par fichier JSON n'existe plus (ni code, ni texte d'interface, ni documentation) ; le modèle des données est dans src/store/format/.
// Les noms recherchés sont assemblés ici pour que ce fichier ne contienne lui-même aucune occurrence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const exists = (p) => access(join(ROOT, p)).then(() => true, () => false);
const j = (...parts) => parts.join('');

async function walk(dir, out = []) {
  for (const e of await readdir(join(ROOT, dir), { withFileTypes: true })) {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) await walk(p, out);
    else out.push(p);
  }
  return out;
}

test('lot 7 : le dossier de la sauvegarde fichier et ses façades n\'existent plus', async () => {
  for (const p of [j('src/back', 'up'), j('src/back', 'up.js'), j('src/store/back', 'up.js'), j('src/components/back', 'up/Back', 'upDialog.js'), j('tests/back', 'up')]) {
    assert.equal(await exists(p), false, `${p} ne doit plus exister`);
  }
  for (const p of ['src/store/format/sanitize.js', 'src/store/format/migrations.js', 'src/store/format/README.md', 'src/store/ids.js']) assert.ok(await exists(p), `${p} doit exister`);
});

test('lot 7 : src/ ne contient plus aucune référence à la sauvegarde fichier (fonctions, chemins, nom de fichier, texte d\'interface)', async () => {
  const forbidden = [j('export', 'Backup'), j('restore', 'Backup'), j('Backup', 'Dialog'), j('merge', 'Backup'), j('parse', 'Backup'), j('backup', 'FileName'), j('nutricible-', 'sauvegarde'), j('src/back', 'up')];
  const files = (await walk('src')).filter((f) => /\.(js|css|md)$/.test(f));
  const errors = [];
  for (const f of files) {
    const text = await readFile(join(ROOT, f), 'utf8');
    for (const word of forbidden) if (text.includes(word)) errors.push(`${f} contient « ${word} »`);
    if (f.endsWith('.js') && new RegExp(`\\b${j('Sauve', 'garde')}\\b`).test(text.replace(/^\s*(\/\/|\*|\/\*).*$/gm, ''))) errors.push(`${f} : texte d'interface « ${j('Sauve', 'garde')} »`);
  }
  assert.ok(errors.length === 0, `\n${errors.join('\n')}`);
});

test('lot 8 : la documentation (docs/, README, CLAUDE.md, index) ne mentionne plus la sauvegarde fichier ni ses chemins', async () => {
  const forbidden = [j('export', 'Backup'), j('restore', 'Backup'), j('Backup', 'Dialog'), j('merge', 'Backup'), j('parse', 'Backup'), j('backup', 'FileName'), j('nutricible-', 'sauvegarde'), j('src/back', 'up'), j('src/store/back', 'up'), j('tests/back', 'up'), j('docs/sauve', 'garde.md'), j('sauve', 'garde JSON'), j('Sauve', 'garde JSON')];
  const files = ['README.md', 'CLAUDE.md', ...(await walk('docs')), ...(await walk('src')).filter((f) => f.endsWith('.md')), ...(await walk('tests')).filter((f) => f.endsWith('.md'))].filter((f) => f.endsWith('.md'));
  const errors = [];
  for (const f of files) {
    const text = await readFile(join(ROOT, f), 'utf8');
    for (const word of forbidden) if (text.includes(word)) errors.push(`${f} contient « ${word} »`);
  }
  assert.ok(errors.length === 0, `\n${errors.join('\n')}`);
  assert.equal(await exists(j('docs/sauve', 'garde.md')), false);
  assert.ok(await exists('docs/synchronisation.md'));
  assert.ok((await readFile(join(ROOT, 'docs/README.md'), 'utf8')).includes('synchronisation.md'), 'docs/README.md doit citer docs/synchronisation.md');
});
