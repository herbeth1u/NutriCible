// src/sync/triggers.js — déclencheurs de synchronisation (§ 5.3) : événements de la page et sondage périodique, branchés sur des gestionnaires.
// Entrées : `{ doc, win, nav, setTimer, clearTimer, now }` (objets de la page et temps injectés) et `{ onSync(raison), onLeave(), onOffline(), lastCycleAt() }`.
// Sorties : attachTriggers, qui renvoie `detach()` (retire les écouteurs et le minuteur de sondage).

import { FOCUS_THROTTLE_MS, POLL_MS } from './config.js';

/**
 * Branche les déclencheurs. `onSync(raison)` avec `raison` = `'poll'` (toutes les POLL_MS, onglet visible et réseau présent), `'visible'`, `'focus'` ou
 * `'online'` (ces trois-là au plus une fois par FOCUS_THROTTLE_MS, comptée depuis le dernier déclenchement ou, si `lastCycleAt()` le donne, le dernier cycle) ;
 * `onLeave()` quand l'onglet se cache ou à `pagehide` ; `onOffline()` à l'événement `offline`. Le sondage est suspendu onglet caché ou hors ligne.
 */
export function attachTriggers({ doc, win, nav, setTimer, clearTimer, now }, { onSync, onLeave, onOffline, lastCycleAt = () => null }) {
  let poll = null;
  let lastFired = -Infinity;
  const canPoll = () => !doc.hidden && nav.onLine !== false;
  const stopPoll = () => { if (poll !== null) { clearTimer(poll); poll = null; } };
  const armPoll = () => { if (poll === null && canPoll()) poll = setTimer(tick, POLL_MS); };
  function tick() { poll = null; armPoll(); onSync('poll'); } // réarmé d'abord : un gestionnaire en échec n'arrête pas le sondage
  let late = null; // `online` limité : rejoué à la fin de la fenêtre, sinon rien ne sort le moteur de `offline` avant l'action de l'utilisateur
  const throttled = (reason) => {
    const t = now();
    const wait = FOCUS_THROTTLE_MS - (t - Math.max(lastFired, lastCycleAt() ?? -Infinity));
    if (wait > 0) {
      if (reason === 'online' && late === null) late = setTimer(() => { late = null; if (nav.onLine !== false) throttled('online'); }, wait);
      return;
    }
    lastFired = t;
    onSync(reason);
  };
  const listeners = [
    [doc, 'visibilitychange', () => { if (doc.hidden) { stopPoll(); onLeave(); } else { armPoll(); throttled('visible'); } }],
    [win, 'focus', () => throttled('focus')],
    [win, 'online', () => { armPoll(); throttled('online'); }],
    [win, 'offline', () => { stopPoll(); onOffline(); if (late !== null) { clearTimer(late); late = null; } }],
    [win, 'pagehide', () => onLeave()],
  ];
  for (const [target, type, fn] of listeners) target.addEventListener(type, fn);
  armPoll();
  return function detach() {
    for (const [target, type, fn] of listeners) target.removeEventListener(type, fn);
    stopPoll();
    if (late !== null) { clearTimer(late); late = null; }
  };
}
