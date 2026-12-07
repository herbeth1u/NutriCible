// src/store/plan-confirm.js — confirmation avant d'écraser la semaine du Planificateur : l'interface ne lance jamais une génération sur un planning existant sans passer ici.
// Entrées : state.plan, state.ui.dialogs ; generatePlan et regeneratePlanDay (plan.js, inchangés) ; pushDialog et toast (ui.js).
// Sorties : requestGenerate, requestReset, requestRegenerateDay (renvoient 'done' ou 'asked'), confirmPlanAction (renvoie vrai si l'action a été exécutée).

import { state } from './state.js';
import { pushDialog, toast } from './ui.js';
import { generatePlan, regeneratePlanDay } from './plan.js';

const UNDO_HINT = '« Annuler » rétablit la version précédente.';

/** Sans planning, l'action s'exécute tout de suite ; sinon la boîte `confirmPlan` s'ouvre (une seule à la fois) et rien ne change tant qu'elle n'est pas confirmée. */
function request(action, index) {
  if (!state.plan) {
    if (action === 'generate') generatePlan();
    else if (action === 'reset') generatePlan({ reset: true });
    return 'done'; // « day » sans planning : rien à régénérer, rien à demander
  }
  if (!state.ui.dialogs.some((d) => d.name === 'confirmPlan')) pushDialog('confirmPlan', { action, index });
  return 'asked';
}
export const requestGenerate = () => request('generate');
export const requestReset = () => request('reset');
export const requestRegenerateDay = (index) => request('day', index);

/**
 * Exécute l'action confirmée. Le planning est relu ici (la synchronisation a pu le changer pendant que la boîte était ouverte) :
 * « generate » et « reset » s'exécutent même s'il a disparu ; « day » prévient si le jour n'existe plus. Renvoie vrai si l'action a été exécutée.
 */
export function confirmPlanAction(action, index) {
  if (action === 'generate' || action === 'reset') {
    if (!generatePlan(action === 'reset' ? { reset: true } : {})) return false;
    toast(`Semaine remplacée. ${UNDO_HINT}`);
    return true;
  }
  if (action !== 'day') return false;
  const label = state.plan?.days[index]?.label;
  if (!label) { toast('Ce jour n\'existe plus.'); return false; }
  if (!regeneratePlanDay(index)) return false;
  toast(`${label} régénéré. ${UNDO_HINT}`);
  return true;
}
