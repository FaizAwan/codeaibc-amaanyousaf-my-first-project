// Completing, holding, recalling and voiding sales. Stock moves here.
import { getState, update } from "./state.js";
import { computeTotals, clearCart } from "./cart.js";
import { round2, uid } from "./utils.js";

export function validatePayment(total) {
  const { cart } = getState();
  if (!cart.items.length) return { ok: false, message: "Add items before completing a sale." };
  if (cart.method === "cash") {
    if (cart.tendered < total) return { ok: false, message: "Cash tendered is less than the total." };
  } else if (cart.method === "split") {
    const cash = round2(cart.splitCash || 0);
    if (cash <= 0 || cash >= total) return { ok: false, message: "Split cash must be more than 0 and less than the total." };
  }
  return { ok: true };
}

export function completeSale() {
  const s = getState();
  const totals = computeTotals();
  const check = validatePayment(totals.total);
  if (!check.ok) return { ok: false, message: check.message };
  for (const l of totals.lines) {
    if (!l.product || l.item.qty > l.product.stock) {
      return { ok: false, message: `Not enough stock for "${l.product?.name || "item"}".` };
    }
  }
  const cash = s.cart.method === "cash" ? round2(s.cart.tendered) : s.cart.method === "split" ? round2(s.cart.splitCash) : 0;
  const card = s.cart.method === "split" ? round2(totals.total - cash) : (s.cart.method === "card" ? totals.total : 0);
  const change = s.cart.method === "cash" ? round2(Math.max(0, cash - totals.total)) : 0;
  const sale = {
    id: uid("sale"),
    number: (s.sales.length ? Math.max(...s.sales.map(x => x.number || 0)) : 0) + 1,
    date: new Date().toISOString(),
    items: totals.lines.map(l => ({ productId: l.item.productId, name: l.product.name, price: l.product.price, qty: l.item.qty, discount: l.disc, net: l.net })),
    subtotal: totals.subtotal,
    lineDiscounts: totals.lineDiscounts,
    orderDiscount: totals.orderDiscount,
    tax: totals.tax,
    taxRate: s.settings.taxRate,
    total: totals.total,
    method: s.cart.method,
    cash, card, change,
    voided: false
  };
  update(st => {
    for (const it of sale.items) {
      const p = st.products.find(x => x.id === it.productId);
      if (p) p.stock = Math.max(0, p.stock - it.qty);
    }
    st.sales.push(sale);
    st.undoStack = [];
    st.cart.items = [];
    st.cart.discount = { type: "fixed", value: 0 };
    st.cart.tendered = 0;
    st.cart.splitCash = 0;
  });
  return { ok: true, sale };
}

export function voidSale(id) {
  const sale = getState().sales.find(x => x.id === id);
  if (!sale || sale.voided) return false;
  update(st => {
    const target = st.sales.find(x => x.id === id);
    target.voided = true;
    for (const it of target.items) {
      const p = st.products.find(x => x.id === it.productId);
      if (p) p.stock += it.qty;
    }
  });
  return true;
}

export function holdOrder() {
  const { cart } = getState();
  if (!cart.items.length) return { ok: false, message: "Nothing to hold." };
  const totals = computeTotals();
  update(s => {
    s.held.push({
      id: uid("hold"),
      date: new Date().toISOString(),
      items: JSON.parse(JSON.stringify(s.cart.items)),
      discount: { ...s.cart.discount },
      total: totals.total
    });
    s.cart.items = [];
    s.cart.discount = { type: "fixed", value: 0 };
    s.cart.tendered = 0;
    s.cart.splitCash = 0;
    s.undoStack = [];
  });
  return { ok: true };
}

export function recallOrder(id) {
  const held = getState().held.find(h => h.id === id);
  if (!held) return { ok: false, message: "Held order not found." };
  update(s => {
    const current = s.cart.items;
    s.held = s.held.filter(h => h.id !== id);
    if (current.length) {
      s.held.push({ id: uid("hold"), date: new Date().toISOString(), items: JSON.parse(JSON.stringify(current)), discount: { ...s.cart.discount }, total: 0 });
    }
    s.cart.items = held.items.filter(i => s.products.some(p => p.id === i.productId));
    s.cart.discount = held.discount || { type: "fixed", value: 0 };
    s.undoStack = [];
  });
  return { ok: true };
}

export function discardHold(id) {
  update(s => { s.held = s.held.filter(h => h.id !== id); });
}

export function resetCartQuiet() { clearCart(); }