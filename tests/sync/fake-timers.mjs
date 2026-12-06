// tests/sync/fake-timers.mjs — temps et minuteurs simulés des tests de synchronisation : aucune attente réelle (ce fichier n'est pas un test).

/**
 * Horloge virtuelle : `now()`, `setTimer(fn, ms)` → identifiant, `clearTimer(id)`, `pending()` (minuteurs armés).
 * `await advance(ms)` fait avancer le temps en déclenchant les minuteurs dans l'ordre (égalité : ordre d'armement) et laisse les promesses se résoudre
 * entre deux minuteurs ; `await flush()` laisse seulement les promesses se résoudre.
 */
export function createFakeTimers(start = 1_700_000_000_000) {
  let time = start;
  let seq = 0;
  const armed = new Map();
  const flush = () => new Promise((resolve) => { setImmediate(resolve); });
  return {
    now: () => time,
    setTimer(fn, ms) { seq += 1; armed.set(seq, { id: seq, at: time + Math.max(0, ms), fn }); return seq; },
    clearTimer(id) { armed.delete(id); },
    pending: () => armed.size,
    flush,
    async advance(ms) {
      const target = time + ms;
      await flush();
      for (;;) {
        const due = [...armed.values()].filter((t) => t.at <= target).sort((a, b) => a.at - b.at || a.id - b.id)[0];
        if (!due) break;
        armed.delete(due.id);
        time = Math.max(time, due.at);
        due.fn();
        await flush();
      }
      time = target;
      await flush();
    },
  };
}

/**
 * Objets de la page simulés (`doc`, `win`, `nav`) avec les événements de la page : `hide()`, `show()`, `focus()`, `goOnline()`, `goOffline()`, `pagehide()`.
 * `listeners()` : nombre d'écouteurs encore branchés.
 */
export function createFakeEnv({ online = true, hidden = false } = {}) {
  const doc = Object.assign(new EventTarget(), { hidden });
  const win = new EventTarget();
  const nav = { onLine: online };
  let count = 0;
  for (const target of [doc, win]) {
    const add = target.addEventListener.bind(target);
    const remove = target.removeEventListener.bind(target);
    target.addEventListener = (...args) => { count += 1; add(...args); };
    target.removeEventListener = (...args) => { count -= 1; remove(...args); };
  }
  const fire = (target, type) => target.dispatchEvent(new Event(type));
  return {
    doc, win, nav,
    listeners: () => count,
    hide() { doc.hidden = true; fire(doc, 'visibilitychange'); },
    show() { doc.hidden = false; fire(doc, 'visibilitychange'); },
    focus: () => fire(win, 'focus'),
    pagehide: () => fire(win, 'pagehide'),
    goOnline() { nav.onLine = true; fire(win, 'online'); },
    goOffline() { nav.onLine = false; fire(win, 'offline'); },
  };
}
