// tests/backup/migration-8.test.mjs : format 8, jour { active, cheat } (lot 3) — migration 7 → 8 et sauvegardes de tous les formats 1 à 7.
// Seul fichier de tests, avec la migration (src/backup/migrations.js), à citer `dayType` et `longActiveKcal` : les fichiers de format 7 et moins en contiennent.
// La table de conversion est figée : ces tests ne lisent jamais data/config.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { APP, FORMAT, MIGRATIONS, emptyUser, migrate, migrateLocal, parseBackup, serialize } from '../../src/backup.js';
import { DAY_TABLE, toActiveCheat } from '../../src/backup/migrations.js';
import { sanitizeProfile } from '../../src/backup/sanitize.js';
import { meal, user } from './fixtures.mjs';
import { FICTIVE } from '../helpers.mjs';

const TYPES = ['repos', 'courte', 'moyenne', 'longue', 'dimanche', 'veille-longue', 'cheat', 'veille-plaisir', 'lendemain-plaisir'];
const EXPECTED = { repos: [0, false], courte: [375, false], moyenne: [1125, false], longue: [1500, false], dimanche: [0, false], 'veille-longue': [0, false], cheat: [375, true], 'veille-plaisir': [375, false], 'lendemain-plaisir': [375, false] };
const WEEK7 = ['j-repos', 'j-courte', 'j-moyenne', 'j-longue', 'j-dimanche', 'j-veille-longue', 'j-cheat'];
const profile7 = (long) => ({ sex: FICTIVE.sex, age: FICTIVE.age, heightCm: FICTIVE.heightCm, weightKg: FICTIVE.weightKg, weightMinKg: null, weightMaxKg: null, restingKcal: null, longActiveKcal: long });
const day7 = (dayType) => ({ dayType, global: 1.15, items: [{ meal: 'col-fb-noix-miel', base: 1 }, { meal: 'perso-m1', base: 0.75, own: 1.5, tweaks: [[0, 'banane', 120]] }] });
const plan7 = (types) => ({ v: 1, seed: 42, adjust: 0.95, days: types.map((dayType, i) => ({ label: `J${i + 1}`, dayType, seed: 10 + i, adjust: 1.1, meals: [['Dîner', 'perso-m1'], ['Déjeuner', 'dej-pois-casses-poulet']], removed: [['Collation', 'col-fb-noix-miel']], tweaks: [['Dîner', 'perso-m1', 0, 'banane', 120]] })) });
const file = (format, data) => JSON.stringify({ app: APP, format, exportedAt: '2026-11-29T10:00:00.000Z', data: { profile: profile7(null), meals: [meal('perso-m1', 'M')], foods: [], foodEdits: {}, deletedFoods: [], replacements: {}, ...data } });

test('format 8 : le format courant est 8, une migration 7 → 8 existe, un fichier de format 9 est refusé', () => {
  assert.equal(FORMAT, 8);
  assert.equal(typeof MIGRATIONS[7], 'function');
  assert.deepEqual(MIGRATIONS[7]({ day: { dayType: 'courte' } }), toActiveCheat({ day: { dayType: 'courte' } }));
  assert.match(parseBackup(JSON.stringify({ app: APP, format: 9, data: {} })).error, /version plus récente/);
});

test('format 8 : table figée type de journée → { active, cheat } (aucune lecture de config.json)', () => {
  assert.ok(Object.isFrozen(DAY_TABLE));
  assert.deepEqual(Object.keys(DAY_TABLE), TYPES);
  for (const t of TYPES) {
    const r = migrate({ app: APP, format: 7, data: { day: day7(t) } }).day;
    assert.deepEqual([r.active, r.cheat], EXPECTED[t], t);
    assert.ok(!('dayType' in r));
    assert.deepEqual(Object.keys(r), ['active', 'cheat', 'global', 'items'], 'active et cheat prennent la place de dayType');
  }
});

test('format 8 : « longue » vaut les calories actives de référence du profil (longActiveKcal), 1 500 sinon ou si elle est nulle', () => {
  const at = (long) => migrate({ app: APP, format: 7, data: { profile: profile7(long), day: day7('longue'), week: WEEK7, plan: plan7(['longue']) } });
  for (const [long, want] of [[2000, 2000], [null, 1500], [0, 1500], [-5, 1500], ['x', 1500]]) {
    const r = at(long);
    assert.equal(r.day.active, want, `jour, longActiveKcal = ${long}`);
    assert.equal(r.week[3].active, want, 'semaine');
    assert.equal(r.plan.days[0].active, want, 'planning');
  }
  assert.ok(!('longActiveKcal' in at(2000).profile));
  assert.ok(!('activeShortcuts' in at(2000).profile), 'plus de raccourcis dans le profil');
});

test('format 8 : semaine type personnalisée → 7 { active, cheat } ; identifiant inconnu : entrée d\'origine du même rang ; null reste null', () => {
  const r = migrate({ app: APP, format: 7, data: { week: WEEK7 } }).week;
  assert.deepEqual(r.map((w) => [w.active, w.cheat]), WEEK7.map((id) => EXPECTED[id.slice(2)]));
  const odd = migrate({ app: APP, format: 7, data: { week: ['j-inconnu', 'j-courte', 'x', 'j-longue', 'j-repos', 'j-repos', 'j-repos'] } }).week;
  assert.deepEqual(odd[0], { active: 375, cheat: false }, 'rang 1 : lundi d\'origine');
  assert.deepEqual(odd[2], { active: 375, cheat: true }, 'rang 3 : le cheat meal d\'origine (mercredi)');
  assert.equal(migrate({ app: APP, format: 7, data: { week: null } }).week, null);
});

test('format 8 : planning v1 → v2, jours convertis, graines, repas, retraits, retouches et ajustements inchangés', () => {
  const p = plan7(TYPES);
  const r = migrate({ app: APP, format: 7, data: { plan: p } }).plan;
  assert.equal(r.v, 2);
  assert.equal(r.seed, 42);
  assert.equal(r.adjust, 0.95);
  r.days.forEach((d, i) => {
    assert.deepEqual([d.active, d.cheat], EXPECTED[TYPES[i]], TYPES[i]);
    const { dayType, ...rest } = p.days[i];
    const { active, cheat, ...kept } = d;
    assert.deepEqual(kept, rest, 'le reste du jour est identique');
  });
  assert.deepEqual(migrate({ app: APP, format: 7, data: { plan: plan7(['inconnu']) } }).plan.days.map((d) => [d.active, d.cheat]), [[375, false]], 'type inconnu : 375 sans cheat');
  assert.equal(migrate({ app: APP, format: 7, data: { plan: null } }).plan, null);
});

test('format 8 : une sauvegarde de chaque format 1 à 7 s\'importe au format 8, sans perte', () => {
  const byFormat = {
    1: {}, // ni « Ma journée » ni planning
    2: { day: day7('courte'), plan: plan7(['courte', 'cheat']) },
    3: { day: day7('moyenne'), plan: plan7(['longue', 'repos']), week: WEEK7 },
    4: { day: day7('veille-longue'), plan: plan7(['dimanche', 'cheat']), week: WEEK7 },
    5: { day: day7('lendemain-plaisir'), plan: plan7(['veille-plaisir']), week: null },
    6: { day: day7('cheat'), plan: { ...plan7(['courte']), month: 7 }, week: WEEK7 },
    7: { day: day7('longue'), plan: { ...plan7(['moyenne', 'cheat']), month: 3 }, week: WEEK7 },
  };
  for (const [format, data] of Object.entries(byFormat)) {
    const f = Number(format);
    if (f < 4) { // pas de retouches avant le format 4
      if (data.day) data.day = { ...data.day, items: data.day.items.map(({ tweaks, ...it }) => it) };
      if (data.plan) data.plan = { ...data.plan, days: data.plan.days.map(({ tweaks, ...d }) => d) };
    }
    const r = parseBackup(file(f, { profile: profile7(f >= 3 ? 1800 : null), ...data }));
    assert.equal(r.ok, true, `format ${f}`);
    assert.deepEqual(r.data.meals.map((m) => m.id), ['perso-m1'], `format ${f} : repas perso`);
    assert.equal(r.data.profile.age, FICTIVE.age);
    assert.ok(!('activeShortcuts' in r.data.profile), `format ${f} : plus de raccourcis`);
    assert.ok(!('longActiveKcal' in r.data.profile));
    if (data.day) {
      assert.equal(typeof r.data.day.active, 'number', `format ${f} : jour`);
      assert.equal(typeof r.data.day.cheat, 'boolean');
      assert.equal(r.data.day.global, 1.15);
      assert.equal(r.data.day.items.length, 2);
      assert.deepEqual(r.data.day.items[1].tweaks, f >= 4 ? [[0, 'banane', 120]] : undefined, 'retouches : formats 4 et suivants');
    } else assert.equal(r.data.day, null);
    if (data.plan) {
      assert.equal(r.data.plan.v, 2);
      assert.equal(r.data.plan.seed, 42);
      assert.ok(r.data.plan.days.every((d) => Number.isInteger(d.active) && typeof d.cheat === 'boolean'), `format ${f} : planning`);
      assert.equal(r.data.plan.days[0].seed, 10);
      assert.equal(r.data.plan.month, data.plan.month ?? null);
    } else assert.equal(r.data.plan, null);
    if (Array.isArray(data.week)) assert.ok(r.data.week.length === 7 && r.data.week.every((w) => Number.isInteger(w.active) && typeof w.cheat === 'boolean'), `format ${f} : semaine`);
    else assert.equal(r.data.week, null);
  }
});

test('format 8 : la migration est idempotente, un fichier réexporté est au format 8 et se relit à l\'identique', () => {
  const raw = { profile: profile7(2000), week: WEEK7, day: day7('moyenne'), plan: plan7(['courte', 'cheat']) };
  const once = toActiveCheat(raw);
  assert.deepEqual(toActiveCheat(once), once, 'déjà converti : rien ne change');
  assert.deepEqual(MIGRATIONS[7](raw), once);
  assert.ok('dayType' in raw.day && 'longActiveKcal' in raw.profile, 'l\'entrée n\'est pas modifiée en place');
  const r = parseBackup(file(7, raw));
  const out = JSON.parse(serialize(r.data, new Date('2026-11-29T10:00:00Z')));
  assert.equal(out.format, 8);
  assert.ok(!/dayType|longActiveKcal/.test(JSON.stringify(out)));
  assert.deepEqual(parseBackup(JSON.stringify(out)).data, r.data);
  const again = parseBackup(file(8, { ...r.data, meals: r.data.meals }));
  assert.deepEqual(again.data.plan, r.data.plan, 'un fichier de format 8 passe sans conversion');
});

test('format 8 : un jour déjà au nouveau format reste intact, et les anciens raccourcis du profil sont ignorés à la lecture', () => {
  const d = { profile: { ...profile7(null), activeShortcuts: [0, 300, 900, 2500] }, day: { active: 900, cheat: true, global: 1, items: [] }, plan: { v: 2, seed: 1, days: [{ label: 'Lundi', active: 900, cheat: true, seed: 1, meals: [] }] } };
  const r = toActiveCheat(d);
  assert.deepEqual(r.profile.activeShortcuts, [0, 300, 900, 2500], 'la migration ne touche pas à un profil qui n\'a pas longActiveKcal');
  assert.ok(!('activeShortcuts' in sanitizeProfile(r.profile)), 'la lecture les ignore');
  assert.deepEqual(r.day, d.day);
  assert.deepEqual(r.plan.days, d.plan.days);
});

test('format 8 : données de forme inattendue : rien ne casse, rien n\'est inventé', () => {
  for (const d of [null, undefined, 'x', 3, [], {}, { week: 'x', day: 4, plan: 'y', profile: [] }, { week: [null, 3, {}], day: { dayType: 5 }, plan: { days: [null, 'x', { dayType: {} }] }, profile: { longActiveKcal: 'x' } }, { plan: { days: 'non' } }]) {
    assert.doesNotThrow(() => toActiveCheat(d));
  }
  assert.equal(toActiveCheat(null), null);
  assert.deepEqual(toActiveCheat({ week: [null, 3] }).week, [null, 3]);
  assert.deepEqual(toActiveCheat({ day: { dayType: 5, global: 1, items: [] } }).day, { active: 0, cheat: false, global: 1, items: [] });
  assert.deepEqual(toActiveCheat({ other: { x: 1 } }), { other: { x: 1 } });
});

test('format 8 : stockage local d\'un navigateur au format 7 : « profil », semaine, jour et planning sont convertis une seule fois', () => {
  const store = new Map(Object.entries({ dataFormat: 7, profile: profile7(2000), week: WEEK7, day: day7('moyenne'), plan: plan7(['courte', 'cheat']), meals: [meal('perso-m1', 'M')] }));
  const kv = { get: (k) => (store.has(k) ? structuredClone(store.get(k)) : undefined), set: (k, v) => store.set(k, v) };
  assert.equal(migrateLocal(kv), 7);
  assert.equal(store.get('dataFormat'), 8);
  assert.ok(!('longActiveKcal' in store.get('profile')) && !('activeShortcuts' in store.get('profile')));
  assert.equal(store.get('week')[3].active, 2000);
  assert.deepEqual([store.get('day').active, store.get('day').cheat], [1125, false]);
  assert.equal(store.get('plan').v, 2);
  assert.deepEqual(store.get('plan').days.map((d) => [d.active, d.cheat]), [[375, false], [375, true]]);
  assert.deepEqual(store.get('meals'), [meal('perso-m1', 'M')], 'les autres clés ne bougent pas');
  const once = JSON.stringify([...store]);
  assert.equal(migrateLocal(kv), 8);
  assert.equal(JSON.stringify([...store]), once, 'idempotent');
});

test('format 8 : un utilisateur vide s\'exporte au format 8 avec ses raccourcis vides', () => {
  const out = JSON.parse(serialize(user(), new Date('2026-11-29T10:00:00Z')));
  assert.equal(out.format, 8);
  assert.ok(!('activeShortcuts' in out.data.profile));
  assert.ok(!('activeShortcuts' in emptyUser().profile));
});
