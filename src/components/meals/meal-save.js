// src/components/meals/meal-save.js — enregistrement du formulaire de repas : repas source et cible d'une substitution, variante identique existante, enregistrement.
// Entrées : `props` du dialogue (`substitution`, `mode`), `emit`, le brouillon `d`, les lignes, `food`, la définition `def()` du repas et la liste d'erreurs.
// Sorties : useMealSave → { source, target, twin, useTwin, save } ; n'écrit que par les actions du store (saveMeal, applyReplace) et ferme le dialogue.
import { computed } from '../../vue.js';
import * as S from '../../store.js';

export function useMealSave({ props, emit, d, lines, food, def, errors }) {
  const source = computed(() => (props.substitution ? S.mealIdx.value.get(props.substitution.sourceMealId) ?? null : null));
  const target = computed(() => (props.substitution?.replace && source.value ? props.substitution.replace : null));

  // Garde-fou : si une variante identique existe déjà, on la propose au lieu d'en créer une nouvelle.
  const twin = computed(() => (props.substitution && lines.length && lines.every((l) => food(l.id)) ? S.findIdentical(def()) : null));
  const useTwin = () => {
    const t = twin.value;
    if (!t) return;
    if (target.value && S.applyReplace(target.value, t.id)) {
      S.toast(`« ${t.name} » existe déjà : il remplace « ${source.value.name} » dans ${S.replaceLabel(target.value)}.`);
      S.closeAllDialogs();
    } else {
      S.closeAllDialogs();
      S.openMealSheet(t.id);
    }
  };

  const save = () => {
    if (errors.value.length) return;
    const name = d.name.trim();
    const id = S.saveMeal(def());
    if (props.substitution) {
      const replaced = !!target.value && S.applyReplace(target.value, id);
      S.toast(replaced ? `Variante « ${name} » enregistrée : elle remplace « ${source.value.name} » dans ${S.replaceLabel(target.value)}.` : `Variante « ${name} » ajoutée à ta bibliothèque.`);
      S.closeAllDialogs();
      return;
    }
    S.toast(props.mode === 'edit' ? 'Repas enregistré.' : 'Repas ajouté à ta bibliothèque.');
    emit('close');
  };
  return { source, target, twin, useTwin, save };
}
