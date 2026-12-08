// Single source of truth. Other modules read via getState() and change via update().
import { loadData, saveData, DEFAULT_SETTINGS } from "./storage.js";

const listeners = new Set();

const initial = loadData();

export const state = {
  products: initial.products,
  categories: initial.categories,
  sales: initial.sales,
  held: initial.held,
  settings: initial.settings,
  cart: { items: [], discount: { type: "fixed", value: 0 }, method: "cash", tendered: 0, splitCash: 0 },
  ui: { route: "sell", category: "all", search: "", reportFrom: "", reportTo: "", productSearch: "", productCategory: "all", mobileCartOpen: false },
  undoStack: []
};

export function getState() { return state; }

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function persist() {
  saveData({
    products: state.products,
    categories: state.categories,
    sales: state.sales,
    held: state.held,
    settings: state.settings
  });
}

// Mutate state, persist and notify subscribers. Pass persist=false for UI-only changes.
export function update(mutator, { persist: doPersist = true, render = true } = {}) {
  mutator(state);
  if (doPersist) persist();
  if (render) listeners.forEach(fn => fn(state));
}

export { DEFAULT_SETTINGS };