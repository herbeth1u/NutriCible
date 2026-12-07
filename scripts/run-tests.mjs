// scripts/run-tests.mjs : lanceur de `npm test` : `node --test` avec autant de fichiers de test en parallèle que de cœurs.
// Par défaut Node en lance un de moins que de cœurs (un cœur reste inactif) ; sur un cœur, un seul. Arguments : ceux de `node --test` (fichiers, `--test-name-pattern`…).
// Sortie : le code de sortie de `node --test`.
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';

const child = spawn(process.execPath, ['--test', `--test-concurrency=${Math.max(1, availableParallelism())}`, ...process.argv.slice(2)], { stdio: 'inherit' });
child.on('close', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
