// tests/sync/engine-sim.mjs — simulation de trois moteurs contre un fournisseur en mémoire partagé (ce fichier n'est pas un test) ; rejouée par engine-sim.test.mjs (300 graines)
// et, hors dépôt, sur 3 000 graines pour la mesure d'acceptation du moteur.
import { createFakeEnv, createFakeTimers } from './fake-timers.mjs';
import { createDevice, mealCopy } from './engine-helpers.mjs';
import { fictiveUser } from './fixtures.mjs';
import { createMemoryProvider, mulberry32 } from './helpers.mjs';
import { newDeviceId } from '../../src/sync/hlc.js';
import { canonical, toRecords } from '../../src/sync/records.js';

const MIN = 60_000;
const DAY = 86_400_000;

/** Plus grand nombre de requêtes dans une fenêtre glissante de 60 s (bornes comprises) d'une liste d'instants croissants. */
export function maxInWindow(times) {
  let best = 0;
  for (let i = 0, j = 0; i < times.length; i += 1) {
    while (times[i] - times[j] > MIN) j += 1;
    best = Math.max(best, i - j + 1);
  }
  return best;
}

/**
 * Un scénario : `devices` moteurs, horloges décalées de ±2 jours au départ (sauts de ±30 min), modifications aléatoires (repas créés, renommés, supprimés, profil,
 * aliments masqués, remplacements), coupures et retours du réseau, focus, onglets cachés, synchronisations demandées, redémarrages, latence variable du fournisseur.
 * Ensuite tous reviennent en ligne et on laisse passer 15 minutes. Renvoie :
 * `converged` (états identiques sur tous les appareils et dans le fichier distant), `oracle` (pour chaque clé, le distant porte le plus grand horodatage jamais écrit),
 * `violations` (un horodatage écrit dans `sync` plus petit que le précédent de la même clé sur le même appareil), `idle` (tous en `idle`, rien en attente),
 * `conflicts` (envois refusés pour révision périmée), `maxPerMin` (requêtes max. d'un appareil sur 60 s glissantes), `requests`, `pushes`, `cycles`, `replaced`.
 */
export async function simulateEngines(seed, { steps = 50, devices = 3 } = {}) {
  const rand = mulberry32(seed);
  const int = (n) => Math.floor(rand() * n);
  const span = (max) => Math.round((rand() * 2 - 1) * max);
  const timers = createFakeTimers();
  const inner = createMemoryProvider({ wait: (ms) => new Promise((resolve) => { timers.setTimer(resolve, ms); }) });
  const stats = { conflicts: 0, violations: 0, modifications: 0 };
  const push = inner.push;
  inner.push = async (...args) => { try { return await push(...args); } catch (e) { if (e.kind === 'conflict') stats.conflicts += 1; throw e; } };
  const user = fictiveUser(2, 1);
  const produced = {};
  let counter = 0;
  const fleet = Array.from({ length: devices }, () => {
    const d = createDevice({ user, inner, timers, deviceId: newDeviceId(rand), offsetMs: span(2 * DAY), random: rand, env: createFakeEnv() });
    const seen = new Map();
    const write = d.port.writeSync;
    d.port.writeSync = (obj) => {
      for (const [key, m] of Object.entries(obj.meta)) {
        if (!produced[key] || m.t > produced[key]) produced[key] = m.t;
        const before = seen.get(key);
        if (before !== undefined && m.t < before) stats.violations += 1;
        if (before !== m.t) { stats.modifications += 1; seen.set(key, m.t); }
      }
      return write(obj);
    };
    return d;
  });

  const edit = (d) => {
    d.port.edit((u) => {
      const k = int(6);
      if (k === 0 || u.meals.length === 0) { counter += 1; u.meals.push(mealCopy(u.meals.length ? u : user, `repas-s${counter}`, `Repas ${counter}`)); }
      else if (k === 1) u.meals[int(u.meals.length)].name = `Renommé ${int(1000)}`;
      else if (k === 2) u.meals.splice(int(u.meals.length), 1);
      else if (k === 3) u.profile = { ...u.profile, weightKg: 60 + int(30) };
      else if (k === 4) { const id = `aliment-recueil-${String(40 + int(5))}`; u.deletedFoods = u.deletedFoods.includes(id) ? u.deletedFoods.filter((x) => x !== id) : [...u.deletedFoods, id]; }
      else u.replacements = { ...u.replacements, 'repas-recueil-30': int(2) ? { 'aliment-recueil-31': `aliment-recueil-${String(60 + int(5))}` } : {} };
    });
    d.engine.notifyChange();
  };
  const toggleNet = (d) => { if (d.net.offline) { d.net.offline = false; d.env.goOnline(); } else { d.net.offline = true; d.env.goOffline(); } };

  for (const d of fleet) { d.engine.start(); await timers.advance(int(5_000)); }
  for (let step = 0; step < steps; step += 1) {
    const d = fleet[int(devices)];
    const r = rand();
    inner.setLatency(int(400));
    if (r < 0.55) edit(d);
    else if (r < 0.65) toggleNet(d);
    else if (r < 0.69) d.skew.ms += span(30 * MIN);
    else if (r < 0.75) d.env.focus();
    else if (r < 0.80) { if (d.env.doc.hidden) d.env.show(); else d.env.hide(); }
    else if (r < 0.85) d.engine.syncNow();
    else if (r < 0.88) { d.engine.stop(); d.engine.start(); }
    await timers.advance(rand() < 0.8 ? int(15_000) : int(3 * MIN));
  }
  inner.setLatency(100);
  for (const d of fleet) { d.net.offline = false; if (d.env.doc.hidden) d.env.show(); d.env.goOnline(); }
  await timers.advance(15 * MIN);
  for (const d of fleet) d.engine.syncNow();
  await timers.advance(5 * MIN);
  // un cycle de lecture du poll peut être en vol à cet instant : on lui laisse le temps de finir (2 s au plus), sans autre requête demandée
  for (let i = 0; i < 40 && fleet.some((d) => d.engine.getStatus().status === 'syncing'); i += 1) await timers.advance(50);

  const states = fleet.map((d) => canonical(Object.fromEntries(toRecords(d.port.snapshot()))));
  const records = JSON.parse(inner.remote().text).records;
  const live = canonical(Object.fromEntries(Object.entries(records).filter(([, rec]) => !rec.x).map(([key, rec]) => [key, rec.v])));
  const keys = Object.keys(produced);
  const out = {
    converged: states.every((s) => s === live),
    oracle: keys.length === Object.keys(records).length && keys.every((k) => records[k]?.t === produced[k]),
    idle: fleet.every((d) => d.engine.getStatus().status === 'idle' && !d.engine.getStatus().dirty),
    conflicts: stats.conflicts, violations: stats.violations, modifications: stats.modifications,
    maxPerMin: Math.max(...fleet.map((d) => maxInWindow(d.log.map((c) => c.at)))),
    requests: fleet.reduce((n, d) => n + d.log.length, 0),
    pushes: fleet.reduce((n, d) => n + d.log.filter((c) => c.op === 'push').length, 0),
    cycles: fleet.reduce((n, d) => n + d.engine.getStatus().cycles, 0),
  };
  for (const d of fleet) d.engine.stop();
  return out;
}
