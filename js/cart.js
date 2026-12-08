// Cart logic: lines, discounts, stock checks and undo history.
import { getState, update } from "./state.js";
import { round2 } from "./utils.js";
import { findProduct } from "./products.js";

const MAX_UNDO = 20;

function snapshot() {
  const c = getState().cart;
  return JSON.parse(JSON.stringify({ items: c.items, discount: c.discount, method: c.method, tendered: c.tendered, splitCash: c.splitCash }));
}

// Pushes the current cart onto the undo stack before any change.
function pushUndo() {
  update(s => {
    s.undoStack.push(snapshot());
    if (s.undoStack.length > MAX_UNDO) s.undoStack.shift();
  }, { persist: false, render: false });
}

export function undo() {
  const s = getState();
  if (!s.undoStack.length) return false;
  update(st => {
    const prev = st.undoStack.pop();
    Object.assign(st.cart, prev);
  }, { persist: false });
  return true;
}

// Returns { ok, message } so the UI can show clear feedback.
export function addToCart(productId, qty = 1) {
  const product = findProduct(productId);
  if (!product) return { ok: false, message: "Product not found." };
  const cart = getState().cart;
  const line = cart.items.find(i => i.productId === productId);
  const current = line ? line.qty : 0;
  if (current + qty > product.stock) {
    return { ok: false, message: `Only ${product.stock} of "${product.name}" in stock.` };
  }
  pushUndo();
  update(s => {
    const l = s.cart.items.find(i => i.productId === productId);
    if (l) l.qty += qty;
    else s.cart.items.push({ productId, qty, discount: 0 });
  }, { persist: false });
  return { ok: true, message: `${product.name} added.` };
}

export function setQty(productId, qty) {
  const product = findProduct(productId);
  if (!product) return { ok: false, message: "Product not found." };
  if (qty < 1) return removeLine(productId);
  if (qty > product.stock) return { ok: false, message: `Only ${product.stock} available.` };
  pushUndo();
  update(s => {
    const l = s.cart.items.find(i => i.productId === productId);
    if (l) l.qty = qty;
  }, { persist: false });
  return { ok: true };
}

export function removeLine(productId) {
  pushUndo();
  update(s => { s.cart.items = s.cart.items.filter(i => i.productId !== productId); }, { persist: false });
  return { ok: true };
}

export function setLineDiscount(productId, amount) {
  const product = findProduct(productId);
  if (!product) return;
  const line = getState().cart.items.find(i => i.productId === productId);
  const max = line ? round2(line.qty * product.price) : 0;
  const value = Math.min(Math.max(0, round2(Number(amount) || 0)), max);
  update(s => {
    const l = s.cart.items.find(i => i.productId === productId);
    if (l) l.discount = value;
  }, { persist: false });
}

export function clearCart() {
  pushUndo();
  update(s => {
    s.cart.items = [];
    s.cart.discount = { type: "fixed", value: 0 };
    s.cart.tendered = 0;
    s.cart.splitCash = 0;
  }, { persist: false });
}

export function setOrderDiscount(type, value) {
  update(s => { s.cart.discount = { type, value: Math.max(0, round2(Number(value) || 0)) }; }, { persist: false });
}

// Returns totals in currency units, all rounded to 2 decimals.
export function computeTotals(cart = getState().cart) {
  const { products, settings } = getState();
  let subtotal = 0, lineDiscounts = 0;
  const lines = cart.items.map(item => {
    const p = products.find(x => x.id === item.productId);
    const gross = p ? round2(p.price * item.qty) : 0;
    const disc = Math.min(item.discount || 0, gross);
    const net = round2(gross - disc);
    subtotal += gross; lineDiscounts += disc;
    return { item, product: p, gross, disc, net };
  });
  subtotal = round2(subtotal);
  lineDiscounts = round2(lineDiscounts);
  const afterLines = round2(subtotal - lineDiscounts);
  let orderDisc = cart.discount.type === "percent"
    ? round2(afterLines * Math.min(cart.discount.value, 100) / 100)
    : round2(Math.min(cart.discount.value, afterLines));
  const taxable = round2(afterLines - orderDisc);
  const tax = round2(taxable * (settings.taxRate || 0) / 100);
  const total = round2(taxable + tax);
  return { lines, subtotal, lineDiscounts, orderDiscount: orderDisc, taxable, tax, total };
}