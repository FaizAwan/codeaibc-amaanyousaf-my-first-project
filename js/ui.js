// Rendering for all views. Every user string passes through escapeHtml.
import { getState, update } from "./state.js";
import { $, $$, money, escapeHtml, formatDateTime, toast, todayISO } from "./utils.js";
import { computeTotals } from "./cart.js";
import { stockStatus } from "./products.js";
import { salesInRange, summarise, dailyTotals, barChartSVG } from "./reports.js";

let lastFocus = null;

export function renderSettingsBrand() {
  $("#shop-brand").textContent = getState().settings.shopName;
}

export function renderSellView() {
  const s = getState();
  renderChips();
  renderGrid();
  renderCart();
  renderPayment();
  $("#btn-undo").disabled = !s.undoStack.length;
  $("#btn-recall").disabled = !s.held.length;
  renderHeld();
  $("#mobile-count").textContent = s.cart.items.reduce((a, i) => a + i.qty, 0);
}

function renderChips() {
  const s = getState();
  const cats = ["all", ...s.categories.filter(c => s.products.some(p => p.category === c))];
  $("#category-chips").innerHTML = cats.map(c => `
    <button type="button" class="chip" data-cat="${escapeHtml(c)}" aria-pressed="${s.ui.category === c}">
      ${c === "all" ? "All" : escapeHtml(c)}
    </button>`).join("");
}

export function renderGrid() {
  const s = getState();
  const q = s.ui.search.trim().toLowerCase();
  const list = s.products.filter(p =>
    (s.ui.category === "all" || p.category === s.ui.category) &&
    (!q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q))
  );
  const grid = $("#product-grid");
  if (!s.products.length) {
    grid.innerHTML = `<p class="empty-state" style="grid-column:1/-1">No products yet. Add some in the Products view.</p>`;
    return;
  }
  if (!list.length) {
    grid.innerHTML = `<p class="empty-state" style="grid-column:1/-1">No products match "${escapeHtml(s.ui.search)}".</p>`;
    return;
  }
  grid.innerHTML = list.map(p => {
    const st = stockStatus(p);
    const label = st === "out" ? "Out of stock" : `${p.stock} left`;
    return `<button type="button" class="product-tile" data-id="${escapeHtml(p.id)}" ${p.stock <= 0 ? "disabled" : ""}
      aria-label="${escapeHtml(p.name)}, ${escapeHtml(money(p.price))}, ${escapeHtml(label)}">
      <div><div class="pname">${escapeHtml(p.name)}</div><div class="psku">${escapeHtml(p.sku)}</div></div>
      <div class="pfoot"><span class="pprice">${escapeHtml(money(p.price))}</span><span class="stock-pill ${st === "ok" ? "" : st}">${escapeHtml(label)}</span></div>
    </button>`;
  }).join("");
}

export function renderCart() {
  const s = getState();
  const t = computeTotals();
  const count = s.cart.items.reduce((a, i) => a + i.qty, 0);
  $("#cart-count").textContent = `${count} ${count === 1 ? "item" : "items"}`;
  $("#cart-lines").innerHTML = t.lines.map(l => {
    if (!l.product) return "";
    const id = escapeHtml(l.product.id);
    return `<div class="line">
      <div class="line-name">${escapeHtml(l.product.name)}<div class="hint">${escapeHtml(money(l.product.price))} each</div></div>
      <div class="line-sub">${escapeHtml(money(l.net))}</div>
      <div class="line-meta">
        <div class="stepper" role="group" aria-label="Quantity for ${escapeHtml(l.product.name)}">
          <button type="button" data-act="dec" data-id="${id}" aria-label="Decrease">−</button>
          <span aria-live="polite">${l.item.qty}</span>
          <button type="button" data-act="inc" data-id="${id}" aria-label="Increase" ${l.item.qty >= l.product.stock ? "disabled" : ""}>+</button>
        </div>
        <label class="sr-only" for="ld-${id}">Line discount for ${escapeHtml(l.product.name)}</label>
        <input class="line-discount" id="ld-${id}" data-line-disc="${id}" type="number" min="0" step="0.01" value="${l.item.discount || 0}" placeholder="Disc.">
        <button type="button" class="line-remove" data-act="remove" data-id="${id}">Remove</button>
      </div>
    </div>`;
  }).join("");
  $("#t-subtotal").textContent = money(t.subtotal - t.lineDiscounts);
  $("#t-taxrate").textContent = String(s.settings.taxRate);
  $("#t-tax").textContent = money(t.tax);
  $("#t-total").textContent = money(t.total);
  $("#btn-complete").disabled = !count;
  $("#btn-hold").disabled = !count;
  $("#btn-clear").disabled = !count;
  $("#discount-type").value = s.cart.discount.type;
  if (document.activeElement?.id !== "discount-value") $("#discount-value").value = s.cart.discount.value;
}

export function renderPayment() {
  const s = getState();
  const t = computeTotals();
  const method = s.cart.method;
  $$('input[name="method"]').forEach(r => { r.checked = r.value === method; });
  $("#cash-block").hidden = method !== "cash";
  $("#split-block").hidden = method !== "split";
  const change = Math.max(0, (s.cart.tendered || 0) - t.total);
  $("#change-out").textContent = method === "cash" ? money(change) : "—";
  $("#split-card").textContent = money(Math.max(0, t.total - (s.cart.splitCash || 0)));
  const qa = $("#quick-amounts");
  const amounts = quickAmounts(t.total);
  qa.innerHTML = amounts.map(a => `<button type="button" data-quick="${a}">${escapeHtml(money(a))}</button>`).join("");
  if (document.activeElement?.id !== "tendered") $("#tendered").value = s.cart.tendered || "";
  if (document.activeElement?.id !== "split-cash") $("#split-cash").value = s.cart.splitCash || "";
}

function quickAmounts(total) {
  const base = Math.ceil(total);
  const set = new Set([round2v(total), base, base + 5 - (base % 5 || 5), base + 10 - (base % 10 || 10), base + 20 - (base % 20 || 20)].map(round2v));
  return [...set].filter(a => a >= total && a > 0).sort((a, b) => a - b).slice(0, 4);
}
const round2v = n => Math.round(n * 100) / 100;

function renderHeld() {
  const s = getState();
  $("#held-list").innerHTML = s.held.map(h => `
    <div class="held-item">
      <span>Held ${escapeHtml(formatDateTime(h.date))} · ${h.items.reduce((a, i) => a + i.qty, 0)} items</span>
      <button type="button" class="btn btn-ghost btn-sm" data-held-recall="${escapeHtml(h.id)}">Recall</button>
      <button type="button" class="btn btn-ghost btn-sm" data-held-discard="${escapeHtml(h.id)}" aria-label="Discard held order">✕</button>
    </div>`).join("");
}

export function renderProducts() {
  const s = getState();
  const catSel = $("#p-cat");
  const current = s.ui.productCategory;
  catSel.innerHTML = `<option value="all">All categories</option>` + s.categories.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
  catSel.value = s.categories.includes(current) || current === "all" ? current : "all";
  const q = s.ui.productSearch.trim().toLowerCase();
  const list = s.products.filter(p =>
    (catSel.value === "all" || p.category === catSel.value) &&
    (!q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q))
  );
  $("#product-rows").innerHTML = list.map(p => {
    const st = stockStatus(p);
    const label = st === "ok" ? "In stock" : st === "low" ? "Low stock" : "Out of stock";
    const id = escapeHtml(p.id);
    return `<tr class="${st === "low" || st === "out" ? "row-low" : ""}">
      <td>${escapeHtml(p.name)}${p.sample ? ` <span class="badge">Sample</span>` : ""}</td>
      <td>${escapeHtml(p.sku)}</td>
      <td>${escapeHtml(p.category)}</td>
      <td class="num">${escapeHtml(money(p.price))}</td>
      <td class="num">${escapeHtml(money(p.cost))}</td>
      <td class="num">${p.stock}</td>
      <td><span class="status ${st}">${label}</span></td>
      <td><div class="row-actions">
        <button type="button" class="btn btn-ghost btn-sm" data-edit="${id}">Edit</button>
        <button type="button" class="btn btn-ghost btn-sm" data-delete="${id}">Delete</button>
      </div></td></tr>`;
  }).join("");
  $("#product-empty").hidden = list.length > 0;
  if (!list.length) $("#product-empty").textContent = s.products.length ? "No products match your filters." : "No products yet. Add one to get started.";
}

export function renderReports() {
  const s = getState();
  const from = s.ui.reportFrom, to = s.ui.reportTo;
  const sales = salesInRange(from, to);
  const sum = summarise(salesInRange("", ""), todayISO());
  $("#m-today").textContent = money(sum.todayTotal);
  $("#m-orders").textContent = String(sum.todayOrders);
  $("#m-avg").textContent = money(sum.avg);
  $("#m-top").textContent = sum.top;
  $("#chart").innerHTML = barChartSVG(dailyTotals(sales));
  $("#sales-rows").innerHTML = [...sales].reverse().map(x => `<tr>
    <td>#${x.number}</td><td>${escapeHtml(formatDateTime(x.date))}</td><td>${escapeHtml(x.method)}</td>
    <td class="num">${x.items.reduce((a, i) => a + i.qty, 0)}</td><td class="num">${escapeHtml(money(x.total))}</td></tr>`).join("");
  $("#sales-empty").hidden = sales.length > 0;
  $("#r-from").value = from; $("#r-to").value = to;
}

export function renderSettingsForm() {
  const st = getState().settings;
  $("#s-name").value = st.shopName;
  $("#s-address").value = st.address || "";
  $("#s-currency").value = st.currency;
  $("#s-tax").value = st.taxRate;
  $("#s-low").value = st.lowStock;
  $("#s-footer").value = st.receiptFooter || "";
}

export function renderReceipt(sale) {
  const st = getState().settings;
  const rows = sale.items.map(i => `<div class="row"><span>${escapeHtml(i.name)} ×${i.qty}</span><span>${escapeHtml(money(i.net))}</span></div>`).join("");
  $("#receipt-body").innerHTML = `
    <h3>${escapeHtml(st.shopName)}</h3>
    ${st.address ? `<div class="c">${escapeHtml(st.address)}</div>` : ""}
    <div class="c">${escapeHtml(formatDateTime(sale.date))}</div>
    <div class="c">Order #${sale.number}</div>
    <hr>${rows}<hr>
    <div class="row"><span>Subtotal</span><span>${escapeHtml(money(sale.subtotal))}</span></div>
    ${sale.lineDiscounts + sale.orderDiscount > 0 ? `<div class="row"><span>Discount</span><span>−${escapeHtml(money(sale.lineDiscounts + sale.orderDiscount))}</span></div>` : ""}
    <div class="row"><span>Tax (${escapeHtml(String(sale.taxRate))}%)</span><span>${escapeHtml(money(sale.tax))}</span></div>
    <div class="row"><strong>Total</strong><strong>${escapeHtml(money(sale.total))}</strong></div>
    <hr>
    <div class="row"><span>Paid by ${escapeHtml(sale.method)}</span><span></span></div>
    ${sale.cash ? `<div class="row"><span>Cash</span><span>${escapeHtml(money(sale.cash))}</span></div>` : ""}
    ${sale.card ? `<div class="row"><span>Card</span><span>${escapeHtml(money(sale.card))}</span></div>` : ""}
    ${sale.change ? `<div class="row"><span>Change</span><span>${escapeHtml(money(sale.change))}</span></div>` : ""}
    <hr><div class="c">${escapeHtml(st.receiptFooter || "")}</div>`;
}

export function setActiveView(route) {
  $$(".view").forEach(v => { v.hidden = v.id !== `view-${route}`; });
  $$(".app-nav a").forEach(a => {
    if (a.dataset.route === route) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
}

export function setFieldError(id, message) {
  const el = document.getElementById(id);
  el.textContent = message || "";
}

// Modal helpers: remember focus, trap Tab, restore focus on close.
export function openDialog(dlg, focusSelector) {
  lastFocus = document.activeElement;
  dlg.showModal();
  requestAnimationFrame(() => { (dlg.querySelector(focusSelector) || dlg.querySelector("input,button"))?.focus(); });
}

export function closeDialog(dlg) {
  if (dlg.open) dlg.close();
  if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
  lastFocus = null;
}

export function trapFocus(dlg, e) {
  if (e.key !== "Tab") return;
  const items = [...dlg.querySelectorAll("button, input, select, [href]")].filter(el => !el.disabled && el.offsetParent !== null);
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

export function confirmDialog(text, okLabel = "Confirm") {
  return new Promise(resolve => {
    const dlg = $("#dlg-confirm");
    $("#dlg-confirm-text").textContent = text;
    $("#confirm-yes").textContent = okLabel;
    const done = v => {
      $("#confirm-yes").removeEventListener("click", yes);
      $("#confirm-no").removeEventListener("click", no);
      dlg.removeEventListener("close", onClose);
      closeDialog(dlg);
      resolve(v);
    };
    const yes = () => done(true);
    const no = () => done(false);
    const onClose = () => done(false);
    $("#confirm-yes").addEventListener("click", yes);
    $("#confirm-no").addEventListener("click", no);
    dlg.addEventListener("close", onClose);
    openDialog(dlg, "#confirm-no");
  });
}

export { toast, update };