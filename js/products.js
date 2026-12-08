// Product catalogue operations and validation.
import { getState, update } from "./state.js";
import { uid, round2 } from "./utils.js";

export function findProduct(id) { return getState().products.find(p => p.id === id); }

export function validateProduct(input, editingId = null) {
  const errors = {};
  const name = (input.name || "").trim();
  const sku = (input.sku || "").trim();
  const category = (input.category || "").trim();
  if (!name) errors.name = "Name is required.";
  if (!sku) errors.sku = "SKU is required.";
  else if (getState().products.some(p => p.sku.toLowerCase() === sku.toLowerCase() && p.id !== editingId)) errors.sku = "SKU must be unique.";
  if (!category) errors.category = "Category is required.";
  const price = Number(input.price), cost = Number(input.cost), stock = Number(input.stock);
  if (input.price === "" || !Number.isFinite(price) || price < 0) errors.price = "Price must be zero or more.";
  if (input.cost === "" || !Number.isFinite(cost) || cost < 0) errors.cost = "Cost must be zero or more.";
  if (input.stock === "" || !Number.isInteger(stock) || stock < 0) errors.stock = "Stock must be a whole number, zero or more.";
  return { errors, value: { name, sku, category, price: round2(price), cost: round2(cost), stock } };
}

export function saveProduct(input, id = null) {
  const { errors, value } = validateProduct(input, id);
  if (Object.keys(errors).length) return { ok: false, errors };
  update(s => {
    if (!s.categories.includes(value.category)) s.categories.push(value.category);
    if (id) Object.assign(s.products.find(p => p.id === id), value, { sample: false });
    else s.products.push({ id: uid("p"), ...value });
  });
  return { ok: true };
}

export function deleteProduct(id) {
  update(s => {
    s.products = s.products.filter(p => p.id !== id);
  });
}

export function deleteSampleProducts() {
  update(s => {
    s.products = s.products.filter(p => !p.sample);
  });
}

export function stockStatus(product) {
  const low = getState().settings.lowStock;
  if (product.stock <= 0) return "out";
  if (product.stock <= low) return "low";
  return "ok";
}

export function productsToCSV(products) {
  const header = ["name", "sku", "category", "price", "cost", "stock"];
  const lines = [header.join(",")];
  products.forEach(p => lines.push([p.name, p.sku, p.category, p.price, p.cost, p.stock].map(v => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(",")));
  return lines.join("\n");
}

// Returns { added, updated, errors[] } for each row. Duplicate SKUs update existing products.
export function importCSVRows(rows) {
  const [header, ...body] = rows;
  const idx = name => header.map(h => h.trim().toLowerCase()).indexOf(name);
  const cols = { name: idx("name"), sku: idx("sku"), category: idx("category"), price: idx("price"), cost: idx("cost"), stock: idx("stock") };
  if (cols.name < 0 || cols.sku < 0 || cols.price < 0) return { added: 0, updated: 0, errors: ["CSV must include name, sku and price columns."] };
  let added = 0, updated = 0; const errors = [];
  body.forEach((r, i) => {
    const get = k => (cols[k] >= 0 ? (r[cols[k]] ?? "").trim() : "");
    const input = { name: get("name"), sku: get("sku"), category: get("category") || "General", price: get("price"), cost: get("cost") || "0", stock: get("stock") || "0" };
    const existing = getState().products.find(p => p.sku.toLowerCase() === input.sku.toLowerCase());
    const { errors: e, value } = validateProduct({ ...input, sku: existing ? input.sku : input.sku }, existing?.id ?? null);
    if (Object.keys(e).length && !existing) { errors.push(`Row ${i + 2}: ${Object.values(e)[0]}`); return; }
    if (existing) {
      if (!value.name || Number.isNaN(Number(input.price))) { errors.push(`Row ${i + 2}: invalid values`); return; }
      update(s => {
        const p = s.products.find(x => x.id === existing.id);
        Object.assign(p, { name: value.name, category: value.category, price: value.price, cost: value.cost, stock: value.stock });
        if (!s.categories.includes(value.category)) s.categories.push(value.category);
      }, { render: false });
      updated++;
    } else {
      update(s => {
        if (!s.categories.includes(value.category)) s.categories.push(value.category);
        s.products.push({ id: uid("p"), ...value });
      }, { render: false });
      added++;
    }
  });
  update(() => {}, { render: true });
  return { added, updated, errors };
}