// src/components/planner/PlannerShopping.js — liste de courses de la semaine : aliments dédoublonnés, quantités cumulées, regroupés par type, avec copie.
// Les titres portent le nombre d'aliments (total et par type) ; chaque ligne a un bouton « Où ? » (pastille : nombre de repas) qui ouvre la modale « Où est-il ? ».
// Entrées : `S.planView.shopping`. Sorties : `S.copyShoppingList` (bouton « Copier la liste »), `S.openDialog('shoppingUsage', { foodId })`.
import * as C from '../../calc.js';
import * as S from '../../store.js';
import { shoppingCountLabel } from '../../planner.js';

export default {
  setup() {
    return {
      view: S.planView, copyList: S.copyShoppingList, fmtQty: C.fmtQty, countLabel: shoppingCountLabel,
      where: (e) => S.openDialog('shoppingUsage', { foodId: e.id }),
      usesLabel: (n) => `${n} repas`,
    };
  },
  template: `
    <section class="card plan-shop" aria-labelledby="plan-shop-h">
      <div class="card-top">
        <h3 id="plan-shop-h" class="card-title">Liste de courses<template v-if="view.shopping.groups.length"> · {{ countLabel(view.shopping) }}</template></h3>
        <button type="button" class="btn" :disabled="!view.shopping.groups.length" @click="copyList">Copier la liste</button>
      </div>
      <p class="muted small">Aliments dédoublonnés, quantités cumulées sur la semaine (portions de chaque jour comprises), regroupés par type. Les féculents et légumes qui se pèsent cru ou cuit sont comptés crus.</p>
      <div v-for="grp in view.shopping.groups" :key="grp.type" class="shop-group">
        <h4>{{ grp.type }} · {{ grp.count }}</h4>
        <ul class="shoplist">
          <li v-for="e in grp.items" :key="e.id">
            <span class="shop-text"><span class="q">{{ fmtQty(e.qty) }}&nbsp;{{ e.unit }}</span> {{ e.name }}<span v-if="e.state" class="muted"> ({{ e.state }})</span><span v-if="e.outOfSeason" class="muted"> (hors saison)</span></span>
            <button type="button" class="btn sm shop-where" :aria-label="'Où est ' + e.name + ' cette semaine ? ' + usesLabel(e.uses)" @click="where(e)">Où ? <span class="badge">{{ usesLabel(e.uses) }}</span></button>
          </li>
        </ul>
      </div>
      <p v-if="!view.shopping.groups.length" class="empty">Aucun aliment à acheter.</p>
      <p v-if="view.shopping.cheat" class="muted small">Le cheat meal (composition libre) n'est pas compté.</p>
    </section>`,
};
