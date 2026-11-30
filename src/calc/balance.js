// src/calc/balance.js — budget de la semaine : dépense, demande, surplus du cheat meal, coupes égales, bonus de la veille d'une grosse sortie.
// Fonctions pures (aucun DOM, aucun Vue, aucun stockage, aucun import) : feuille de src/calc/. Aucun arrondi : l'affichage passe par fmtInt.
// Entrées : les jours { active, cheat, cheatKcal? }, la dépense de repos du profil (restKcal), les paramètres de config (balanceParams).
// Sorties : balanceParams, balanceWeek, consumeActive.
// Algorithme : spécification « Modèle de calcul », étapes 1 à 7. Le module n'est appelé que si le profil est complet.

/** Paramètres du calcul, lus dans config.json (cheat.kcal, balance.cutCap, balance.eveBonus). */
export function balanceParams(config) {
  const { cheat, balance } = config;
  return { cheatKcal: cheat.kcal, cutCap: balance.cutCap, rate: balance.eveBonus.rate, fromActive: balance.eveBonus.fromActive, maxKcal: balance.eveBonus.maxKcal };
}

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * Budget de chaque jour d'une semaine (circulaire : la veille du premier jour est le dernier).
 * @param {{active:number, cheat:boolean, cheatKcal?:number}[]} days au moins 2 jours (7 en production)
 * @param {number} rest dépense de repos du profil, > 0 (TypeError sinon)
 * @param {{cheatKcal:number, cutCap:number, rate:number, fromActive:number, maxKcal:number}} params voir balanceParams
 * @returns {{days: {expenditure:number, demand:number, surplus:number, cut:number, bonus:number, take:number, budget:number}[],
 *   week: {surplus:number, repaid:number, unrepaid:number, expenditureTotal:number, budgetTotal:number}}}
 */
export function balanceWeek(days, rest, params) {
  if (!finite(rest) || rest <= 0) throw new TypeError(`balanceWeek : dépense de repos invalide (${rest}) ; l'appelant ne doit pas appeler sans profil complet`);
  if (!Array.isArray(days) || days.length < 2) throw new TypeError('balanceWeek : au moins 2 jours sont nécessaires');
  const { cutCap, rate, fromActive, maxKcal } = params;
  const n = days.length;
  const active = days.map((d) => (finite(d?.active) && d.active > 0 ? d.active : 0)); // négatif ou non fini : 0
  const cheat = days.map((d) => d?.cheat === true);

  // 1. dépense, 2. demande, 3. surplus de la semaine
  const E = active.map((a) => rest + a);
  const K = days.map((d) => (finite(d?.cheatKcal) && d.cheatKcal >= 0 ? d.cheatKcal : params.cheatKcal)); // kcal réelles du cheat meal du jour, sinon config.cheat.kcal
  const D = E.map((e, i) => (cheat[i] ? Math.max(K[i], e) : e));
  const S = D.reduce((sum, d, i) => sum + (d - E[i]), 0);

  // 4. capacité de coupe : jamais un jour de cheat meal ; 5. remboursement par coupes égales (remplissage d'eau)
  const room = cheat.map((c) => (c ? 0 : cutCap * rest));
  const cut = new Array(n).fill(0);
  let left = S;
  let open = room.map((r, i) => (r > 0 ? i : -1)).filter((i) => i >= 0);
  while (left > 1e-9 && open.length) {
    const share = left / open.length;
    const next = [];
    for (const i of open) {
      const t = Math.min(share, room[i] - cut[i]);
      cut[i] += t;
      left -= t;
      if (room[i] - cut[i] > 1e-9) next.push(i);
    }
    open = next;
  }
  const unrepaid = left > 1e-9 ? left : 0; // surplus non remboursé, jamais caché ; sous la tolérance de la boucle, c'est un résidu flottant : 0 exactement

  // 6. bonus de la veille, après le remboursement : donné par la veille i, repris sur le jour j de la sortie
  const bonus = new Array(n).fill(0);
  const take = new Array(n).fill(0);
  for (let j = 0; j < n; j++) {
    const i = (j + n - 1) % n;
    if (cheat[j] || cheat[i] || active[j] < fromActive) continue;
    const want = Math.max(0, Math.min(maxKcal, rate * active[j]));
    const free = Math.max(0, room[j] - cut[j] - take[j]);
    const g = Math.min(want, free);
    bonus[i] += g;
    take[j] += g;
  }

  // 7. budget
  const out = days.map((_, i) => ({ expenditure: E[i], demand: D[i], surplus: D[i] - E[i], cut: cut[i], bonus: bonus[i], take: take[i], budget: D[i] - cut[i] + bonus[i] - take[i] }));
  return {
    days: out,
    week: { surplus: S, repaid: S - unrepaid, unrepaid, expenditureTotal: E.reduce((a, b) => a + b, 0), budgetTotal: out.reduce((a, d) => a + d.budget, 0) },
  };
}

/** Calories actives qui « consomment » un cheat meal de `cheatKcal` kcal : de quoi porter la dépense du jour à ce niveau (0 si le repos suffit). */
export const consumeActive = (rest, cheatKcal) => Math.max(0, cheatKcal - rest);
