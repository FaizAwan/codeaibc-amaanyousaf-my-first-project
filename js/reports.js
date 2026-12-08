// Aggregates completed sales for a date range and builds the bar chart SVG.
import { getState } from "./state.js";
import { round2, dateOnly, money, escapeHtml } from "./utils.js";

export function salesInRange(from, to) {
  return getState().sales.filter(s => {
    if (s.voided) return false;
    const d = dateOnly(s.date);
    return (!from || d >= from) && (!to || d <= to);
  });
}

export function summarise(sales, todayISO) {
  const today = sales.filter(s => dateOnly(s.date) === todayISO);
  const todayTotal = round2(today.reduce((a, s) => a + s.total, 0));
  const count = sales.length;
  const avg = count ? round2(sales.reduce((a, s) => a + s.total, 0) / count) : 0;
  const counts = new Map();
  sales.forEach(s => s.items.forEach(i => counts.set(i.name, (counts.get(i.name) || 0) + i.qty)));
  let top = "—";
  let max = 0;
  counts.forEach((q, name) => { if (q > max) { max = q; top = `${name} (${q})`; } });
  return { todayTotal, todayOrders: today.length, avg, top };
}

export function dailyTotals(sales) {
  const map = new Map();
  sales.forEach(s => { const d = dateOnly(s.date); map.set(d, round2((map.get(d) || 0) + s.total)); });
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

// Returns SVG markup; labels are only dates and numbers, so no user text is injected.
export function barChartSVG(data) {
  if (!data.length) return `<p class="empty-state">No sales to chart for this range.</p>`;
  const W = 640, H = 220, pad = 34;
  const max = Math.max(...data.map(d => d[1]), 1);
  const bw = (W - pad * 2) / data.length;
  const bars = data.map(([day, total], i) => {
    const h = ((H - pad * 2) * total) / max;
    const x = pad + i * bw + bw * 0.15;
    const y = H - pad - h;
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw * 0.7).toFixed(1)}" height="${h.toFixed(1)}" rx="3"><title>${escapeHtml(day)}: ${escapeHtml(money(total))}</title></rect>
      ${data.length <= 14 ? `<text x="${(x + bw * 0.35).toFixed(1)}" y="${H - 12}" text-anchor="middle">${escapeHtml(day.slice(5))}</text>` : ""}`;
  }).join("");
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" width="100%" height="100%">
    <line x1="${pad}" y1="${H - pad}" x2="${W - pad}" y2="${H - pad}" stroke="currentColor" stroke-opacity=".25"/>
    <text x="${pad - 6}" y="${pad}" text-anchor="end">${escapeHtml(money(max))}</text>
    <g class="chart-bars">${bars}</g></svg>`;
}

export function reportCSV(sales) {
  const rows = [["order", "date", "method", "items", "subtotal", "discount", "tax", "total"]];
  sales.forEach(s => rows.push([
    s.number, s.date, s.method, s.items.reduce((a, i) => a + i.qty, 0),
    s.subtotal, round2(s.lineDiscounts + s.orderDiscount), s.tax, s.total
  ]));
  return rows.map(r => r.map(v => { const t = String(v ?? ""); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; }).join(",")).join("\n");
}