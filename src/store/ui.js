// src/store/ui.js — interface : onglet, pile de boîtes de dialogue, toast, thème, copie dans le presse-papiers, téléchargement.
// Entrées : state (state.ui, state.theme) ; le DOM quand il existe (le module reste importable sous Node).
// Sorties : setTab, openDialog, pushDialog, replaceDialog, closeDialog, closeAllDialogs, toast, cycleTheme, copyText, copyWithToast, downloadFile ; applyTheme (interne au dossier).

import { state } from './state.js';

let toastTimer;
export const setTab = (t) => { state.ui.tab = t; };
// Boîtes de dialogue : une pile (la dernière est au premier plan). `openDialog` repart d'une pile vide ;
// `pushDialog` empile par-dessus (la fermer revient à la précédente) ; `replaceDialog` remplace celle du dessus.
let dialogSeq = 0;
const dialogEntry = (name, props) => ({ id: (dialogSeq += 1), name, props });
export const openDialog = (name, props = {}) => { state.ui.dialogs = [dialogEntry(name, props)]; };
export const pushDialog = (name, props = {}) => { state.ui.dialogs.push(dialogEntry(name, props)); };
export const replaceDialog = (name, props = {}) => { state.ui.dialogs.splice(Math.max(0, state.ui.dialogs.length - 1), 1, dialogEntry(name, props)); };
/** Ferme la boîte `id`, ou celle du dessus. */
export const closeDialog = (id) => {
  const i = id === undefined ? state.ui.dialogs.length - 1 : state.ui.dialogs.findIndex((d) => d.id === id);
  if (i >= 0) state.ui.dialogs.splice(i, 1);
};
export const closeAllDialogs = () => { state.ui.dialogs = []; };
export function toast(msg) {
  state.ui.toast = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { state.ui.toast = ''; }, 4000);
}

export function applyTheme() {
  if (typeof document === 'undefined') return;
  if (state.theme === 'light' || state.theme === 'dark') document.documentElement.dataset.theme = state.theme;
  else delete document.documentElement.dataset.theme;
}
export function cycleTheme() { state.theme = state.theme === 'auto' ? 'dark' : state.theme === 'dark' ? 'light' : 'auto'; }

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* repli ci-dessous */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}
export async function copyWithToast(text, label = 'Copié dans le presse-papiers.') {
  toast((await copyText(text)) ? label : 'Copie impossible : sélectionne le texte manuellement.');
}

export function downloadFile(name, text, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
