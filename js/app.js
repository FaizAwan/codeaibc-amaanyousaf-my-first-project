// Entry point: wires state, views, events and keyboard shortcuts.
import { getState, update, subscribe, DEFAULT_SETTINGS } from "./state.js";
import { defaults } from "./storage.js";
import { $, $$, toast, debounce, money, todayISO, downloadFile, parseCSV } from "./utils.js";
import * as UI from "./ui.js";
import * as Cart from "./cart.js";
import * as Products from "./products.js";
import * as Sales from "./sales.js";
import * as Reports from "./reports.js";
import { onRouteChange, applyMeta, navigate, currentRoute } from "./router.js";

let editingProductId = null;
let lastReceiptSale = null;

// ---------- Rendering ----------
function renderAll() {
  const s = getState();
  UI.renderSettingsBrand();
  const route = currentRoute();
  UI.setActiveView(route);
  if (route === "sell") UI.renderSellView();
  if (route === "products") UI.renderProducts();
  if (route === "reports") UI.renderReports();
  if (route === "settings") UI.renderSettingsForm();
  $("#cart").classList.toggle("open", s.ui.mobileCartOpen);
  $("#mobile-cart-toggle").setAttribute("aria-expanded", String(s.ui.mobileCartOpen));
}

function notify(result, okMessage) {
  if (result.ok === false && result.message) toast(result.message, "error");
  else if (okMessage) toast(okMessage, "success");
}

// ---------- Sell ----------
function addByCode(query) {
  const q = query.trim().toLowerCase();
  if (!q) return;
  const s = getState();
  const match = s.products.find(p => p.sku.toLowerCase() === q)
    || s.products.find(p => p.name.toLowerCase() === q);
  if (match) {
    const r = Cart.addToCart(match.id, 1);
    notify(r);
    update(st => { st.ui.search = ""; }, { persist: false, render: false });
    $("#search").value = "";
    UI.renderSellView();
    UI.renderGrid();
  } else {
    toast("No product matches that code.", "error");
  }
}

function bindSell() {
  const search = $("#search");
  const applySearch = debounce(() => {
    update(s => { s.ui.search = search.value; }, { persist: false, render: false });
    UI.renderGrid();
  }, 150);
  search.addEventListener("input", applySearch);
  search.addEventListener("keydown", e => {
    if (e.key === "Enter") {
      e.preventDefault();
      const q = search.value.trim();
      const hit = getState().products.filter(p => p.name.toLowerCase().includes(q.toLowerCase()) || p.sku.toLowerCase() === q.toLowerCase());
      if (hit.length === 1 || getState().products.some(p => p.sku.toLowerCase() === q.toLowerCase())) addByCode(q);
      else if (hit.length) notify(Cart.addToCart(hit[0].id, 1));
    }
  });

  $("#category-chips").addEventListener("click", e => {
    const b = e.target.closest("[data-cat]");
    if (!b) return;
    update(s => { s.ui.category = b.dataset.cat; }, { persist: false, render: false });
    UI.renderChips(); UI.renderGrid();
  });

  $("#product-grid").addEventListener("click", e => {
    const tile = e.target.closest(".product-tile");
    if (!tile) return;
    notify(Cart.addToCart(tile.dataset.id, 1));
    UI.renderSellView();
    tile.focus?.();
  });

  $("#cart-lines").addEventListener("click", e => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    const id = b.dataset.id;
    const line = getState().cart.items.find(i => i.productId === id);
    if (!line) return;
    if (b.dataset.act === "inc") notify(Cart.setQty(id, line.qty + 1));
    if (b.dataset.act === "dec") notify(Cart.setQty(id, line.qty - 1));
    if (b.dataset.act === "remove") { Cart.removeLine(id); toast("Item removed."); }
    UI.renderSellView();
  });

  $("#cart-lines").addEventListener("change", e => {
    const inp = e.target.closest("[data-line-disc]");
    if (!inp) return;
    Cart.setLineDiscount(inp.dataset.lineDisc, inp.value);
    UI.renderSellView();
  });

  const orderDiscount = debounce(() => {
    Cart.setOrderDiscount($("#discount-type").value, $("#discount-value").value);
    UI.renderSellView();
  }, 200);
  $("#discount-type").addEventListener("change", orderDiscount);
  $("#discount-value").addEventListener("input", orderDiscount);

  $$('input[name="method"]').forEach(r => r.addEventListener("change", () => {
    update(s => { s.cart.method = r.value; }, { persist: false, render: false });
    UI.renderPayment();
    $("#pay-error").textContent = "";
  }));

  const tendered = debounce(() => {
    update(s => { s.cart.tendered = Number($("#tendered").value) || 0; }, { persist: false, render: false });
    UI.renderPayment();
  }, 100);
  $("#tendered").addEventListener("input", tendered);
  $("#split-cash").addEventListener("input", debounce(() => {
    update(s => { s.cart.splitCash = Number($("#split-cash").value) || 0; }, { persist: false, render: false });
    UI.renderPayment();
  }, 100));

  $("#quick-amounts").addEventListener("click", e => {
    const b = e.target.closest("[data-quick]");
    if (!b) return;
    update(s => { s.cart.tendered = Number(b.dataset.quick); }, { persist: false, render: false });
    $("#tendered").value = b.dataset.quick;
    UI.renderPayment();
  });

  $("#btn-undo").addEventListener("click", () => {
    if (Cart.undo()) { toast("Last change undone."); UI.renderSellView(); }
  });
  $("#btn-hold").addEventListener("click", () => {
    const r = Sales.holdOrder(); notify(r, "Order held."); UI.renderSellView();
  });
  $("#btn-recall").addEventListener("click", () => {
    const first = getState().held[0];
    if (!first) return;
    const r = Sales.recallOrder(first.id); notify(r, "Held order recalled."); UI.renderSellView();
  });
  $("#btn-clear").addEventListener("click", async () => {
    const n = getState().cart.items.length;
    if (n && !await UI.confirmDialog(`Clear ${n} line(s) from the cart?`, "Clear cart")) return;
    Cart.clearCart(); toast("Cart cleared."); UI.renderSellView();
  });
  $("#btn-complete").addEventListener("click", completeSale);

  $("#held-list").addEventListener("click", async e => {
    const rec = e.target.closest("[data-held-recall]");
    const dis = e.target.closest("[data-held-discard]");
    if (rec) { notify(Sales.recallOrder(rec.dataset.heldRecall), "Held order recalled."); UI.renderSellView(); }
    if (dis && await UI.confirmDialog("Discard this held order?", "Discard")) {
      Sales.discardHold(dis.dataset.heldDiscard); toast("Held order discarded."); UI.renderSellView();
    }
  });

  $("#mobile-cart-toggle").addEventListener("click", () => {
    update(s => { s.ui.mobileCartOpen = true; }, { persist: false, render: false });
    renderAll();
    $("#cart").querySelector("button, input")?.focus();
  });
}

function completeSale() {
  const t = Cart.computeTotals();
  const check = Sales.validatePayment(t.total);
  if (!check.ok) {
    $("#pay-error").textContent = check.message;
    toast(check.message, "error");
    return;
  }
  $("#pay-error").textContent = "";
  const result = Sales.completeSale();
  if (!result.ok) { $("#pay-error").textContent = result.message; toast(result.message, "error"); return; }
  lastReceiptSale = result.sale;
  UI.renderReceipt(result.sale);
  UI.openDialog($("#dlg-receipt"), "#btn-print");
  toast(`Sale #${result.sale.number} complete.`, "success");
  update(s => { s.ui.mobileCartOpen = false; }, { persist: false, render: false });
  UI.renderSellView();
}

// ---------- Products ----------
function openProductForm(id = null) {
  editingProductId = id;
  const p = id ? getState().products.find(x => x.id === id) : null;
  $("#dlg-product-title").textContent = p ? "Edit product" : "Add product";
  $("#f-name").value = p?.name || "";
  $("#f-sku").value = p?.sku || "";
  $("#f-cat").value = p?.category || "";
  $("#f-price").value = p?.price ?? "";
  $("#f-cost").value = p?.cost ?? "";
  $("#f-stock").value = p?.stock ?? "";
  $("#cat-list").innerHTML = getState().categories.map(c => `<option value="${c.replace(/"/g, "&quot;")}"></option>`).join("");
  $("#product-error").textContent = "";
  UI.openDialog($("#dlg-product"), "#f-name");
}

function bindProducts() {
  $("#p-search").addEventListener("input", debounce(e => {
    update(s => { s.ui.productSearch = e.target.value; }, { persist: false, render: false });
    UI.renderProducts();
  }, 150));
  $("#p-cat").addEventListener("change", e => {
    update(s => { s.ui.productCategory = e.target.value; }, { persist: false, render: false });
    UI.renderProducts();
  });
  $("#btn-add-product").addEventListener("click", () => openProductForm());
  $("#product-rows").addEventListener("click", async e => {
    const edit = e.target.closest("[data-edit]");
    const del = e.target.closest("[data-delete]");
    if (edit) openProductForm(edit.dataset.edit);
    if (del) {
      const p = getState().products.find(x => x.id === del.dataset.delete);
      if (p && await UI.confirmDialog(`Delete "${p.name}"? This cannot be undone.`, "Delete")) {
        Products.deleteProduct(p.id); toast("Product deleted.", "success"); UI.renderProducts();
      }
    }
  });

  $("#product-form").addEventListener("submit", e => {
    e.preventDefault();
    const input = {
      name: $("#f-name").value, sku: $("#f-sku").value, category: $("#f-cat").value,
      price: $("#f-price").value, cost: $("#f-cost").value, stock: $("#f-stock").value
    };
    const r = Products.saveProduct(input, editingProductId);
    if (!r.ok) {
      const first = Object.values(r.errors)[0];
      $("#product-error").textContent = first;
      return;
    }
    UI.closeDialog($("#dlg-product"));
    toast(editingProductId ? "Product updated." : "Product added.", "success");
    UI.renderProducts();
  });

  $("#btn-csv-export").addEventListener("click", () => {
    downloadFile("products.csv", Products.productsToCSV(getState().products), "text/csv");
    toast("Products exported.", "success");
  });
  $("#btn-csv-import").addEventListener("click", () => $("#csv-file").click());
  $("#csv-file").addEventListener("change", async e => {
    const file = e.target.files[0];
    if (!file) return;
    const text = await file.text();
    const res = Products.importCSVRows(parseCSV(text));
    if (res.errors.length) toast(res.errors[0], "error");
    toast(`Imported: ${res.added} added, ${res.updated} updated.`, "success");
    e.target.value = "";
    UI.renderProducts();
  });
}

// ---------- Reports ----------
function bindReports() {
  $("#r-from").addEventListener("change", e => { update(s => { s.ui.reportFrom = e.target.value; }, { persist: false, render: false }); UI.renderReports(); });
  $("#r-to").addEventListener("change", e => { update(s => { s.ui.reportTo = e.target.value; }, { persist: false, render: false }); UI.renderReports(); });
  $("#btn-report-csv").addEventListener("click", () => {
    const s = getState();
    const sales = Reports.salesInRange(s.ui.reportFrom, s.ui.reportTo);
    downloadFile("sales-report.csv", Reports.reportCSV(sales), "text/csv");
    toast("Report exported.", "success");
  });
}

// ---------- Settings ----------
function bindSettings() {
  $("#settings-form").addEventListener("submit", e => {
    e.preventDefault();
    const name = $("#s-name").value.trim();
    const currency = $("#s-currency").value.trim();
    const tax = Number($("#s-tax").value);
    const low = Number($("#s-low").value);
    if (!name) return ($("#settings-error").textContent = "Shop name is required.");
    if (!currency) return ($("#settings-error").textContent = "Currency symbol is required.");
    if (!Number.isFinite(tax) || tax < 0 || tax > 100) return ($("#settings-error").textContent = "Tax rate must be between 0 and 100.");
    if (!Number.isInteger(low) || low < 0) return ($("#settings-error").textContent = "Low-stock threshold must be a whole number.");
    $("#settings-error").textContent = "";
    update(s => {
      s.settings = { ...s.settings, shopName: name, address: $("#s-address").value.trim(), currency, taxRate: tax, lowStock: low, receiptFooter: $("#s-footer").value.trim() };
    });
    toast("Settings saved.", "success");
  });

  $("#btn-backup").addEventListener("click", () => {
    const s = getState();
    const data = { schemaVersion: 1, products: s.products, categories: s.categories, sales: s.sales, held: s.held, settings: s.settings };
    downloadFile(`pos-backup-${todayISO()}.json`, JSON.stringify(data, null, 2), "application/json");
    toast("Backup downloaded.", "success");
  });

  $("#btn-restore").addEventListener("click", () => $("#restore-file").click());
  $("#restore-file").addEventListener("change", async e => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (!await UI.confirmDialog("Restore will replace all current data. Continue?", "Restore")) return;
    try {
      const obj = JSON.parse(await file.text());
      const valid = obj && Array.isArray(obj.products) && Array.isArray(obj.sales) && Array.isArray(obj.held) && obj.settings && typeof obj.settings === "object";
      if (!valid) throw new Error("Invalid backup file.");
      const { sanitize } = await import("./storage.js");
      const clean = sanitize(obj);
      update(s => {
        s.products = clean.products; s.categories = clean.categories;
        s.sales = clean.sales; s.held = clean.held; s.settings = clean.settings;
        s.cart.items = []; s.undoStack = [];
      });
      toast("Backup restored.", "success");
    } catch (err) {
      toast(err.message || "Could not read backup.", "error");
    }
  });

  $("#btn-reset").addEventListener("click", async () => {
    if (!await UI.confirmDialog("Reset all data to the starter sample? This cannot be undone.", "Reset data")) return;
    const d = defaults();
    update(s => {
      s.products = d.products; s.categories = d.categories; s.sales = []; s.held = [];
      s.settings = { ...DEFAULT_SETTINGS }; s.cart.items = []; s.undoStack = [];
    });
    toast("Data reset.", "success");
  });
}

// ---------- Receipt & modals ----------
function bindModals() {
  $("#btn-print").addEventListener("click", () => window.print());
  document.querySelectorAll("dialog").forEach(dlg => {
    dlg.addEventListener("keydown", e => UI.trapFocus(dlg, e));
    dlg.addEventListener("cancel", e => { e.preventDefault(); UI.closeDialog(dlg); });
    dlg.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => UI.closeDialog(dlg)));
  });
}

// ---------- Shortcuts & theme ----------
function bindGlobal() {
  document.addEventListener("keydown", e => {
    const tag = (e.target.tagName || "").toLowerCase();
    const typing = ["input", "textarea", "select"].includes(tag);
    if (e.key === "/" && !typing && !document.querySelector("dialog[open]")) {
      e.preventDefault();
      navigate("sell");
      $("#search").focus();
    }
    if (e.key === "F2" && currentRoute() === "sell") { e.preventDefault(); completeSale(); }
  });

  const root = document.documentElement;
  const saved = (() => { try { return localStorage.getItem("posstudio:theme"); } catch { return null; } })();
  if (saved) root.dataset.theme = saved;
  $("#theme-toggle").addEventListener("click", () => {
    const dark = root.dataset.theme === "dark" || (root.dataset.theme === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
    root.dataset.theme = dark ? "light" : "dark";
    try { localStorage.setItem("posstudio:theme", root.dataset.theme); } catch {}
  });
}

function init() {
  subscribe(renderAll);
  bindSell();
  bindProducts();
  bindReports();
  bindSettings();
  bindModals();
  bindGlobal();
  window.addEventListener("hashchange", () => {
    applyMeta(currentRoute());
    update(s => { s.ui.route = currentRoute(); }, { persist: false, render: false });
    if (currentRoute() === "products") UI.renderProducts();
    renderAll();
  });
  onRouteChange(route => {
    applyMeta(route);
    update(s => { s.ui.route = route; }, { persist: false, render: false });
    renderAll();
  });
  $("#main").focus({ preventScroll: true });
}

init();