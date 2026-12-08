// localStorage wrapper with schema versioning, validation and safe fallbacks.
export const STORAGE_KEY = "posstudio:v1";
export const SCHEMA_VERSION = 1;

export const DEFAULT_SETTINGS = {
  shopName: "My Shop",
  address: "",
  currency: "$",
  taxRate: 0,
  receiptFooter: "Thank you for your visit!",
  lowStock: 5
};

const SAMPLE_CATEGORIES = ["Drinks", "Bakery", "Snacks"];
export const SAMPLE_PRODUCTS = [
  { id: "sample-1", name: "[Sample] Espresso", sku: "DRK-001", category: "Drinks", price: 2.5, cost: 0.8, stock: 40, sample: true },
  { id: "sample-2", name: "[Sample] Cappuccino", sku: "DRK-002", category: "Drinks", price: 3.6, cost: 1.1, stock: 30, sample: true },
  { id: "sample-3", name: "[Sample] Orange juice", sku: "DRK-003", category: "Drinks", price: 3.2, cost: 1.4, stock: 4, sample: true },
  { id: "sample-4", name: "[Sample] Croissant", sku: "BAK-001", category: "Bakery", price: 2.9, cost: 1.0, stock: 18, sample: true },
  { id: "sample-5", name: "[Sample] Blueberry muffin", sku: "BAK-002", category: "Bakery", price: 3.1, cost: 1.2, stock: 0, sample: true },
  { id: "sample-6", name: "[Sample] Salted crisps", sku: "SNK-001", category: "Snacks", price: 1.9, cost: 0.7, stock: 25, sample: true }
];

export function defaults() {
  return {
    schemaVersion: SCHEMA_VERSION,
    products: SAMPLE_PRODUCTS.map(p => ({ ...p })),
    categories: [...SAMPLE_CATEGORIES],
    sales: [],
    held: [],
    settings: { ...DEFAULT_SETTINGS }
  };
}

const isNum = v => typeof v === "number" && Number.isFinite(v);
const isStr = v => typeof v === "string";

function validProduct(p) {
  return p && isStr(p.id) && isStr(p.name) && isStr(p.sku) && isStr(p.category)
    && isNum(p.price) && p.price >= 0 && isNum(p.cost) && p.cost >= 0
    && isNum(p.stock) && p.stock >= 0 && Number.isInteger(p.stock);
}

function validSale(s) {
  return s && isStr(s.id) && isStr(s.date) && isNum(s.total) && Array.isArray(s.items)
    && isStr(s.method) && typeof s.voided === "boolean";
}

// Returns a clean data object; anything corrupted falls back to defaults.
export function sanitize(raw) {
  const base = defaults();
  if (!raw || typeof raw !== "object") return base;
  const settings = { ...DEFAULT_SETTINGS, ...(raw.settings || {}) };
  settings.taxRate = isNum(settings.taxRate) ? Math.max(0, settings.taxRate) : 0;
  settings.lowStock = Number.isInteger(settings.lowStock) && settings.lowStock >= 0 ? settings.lowStock : 5;
  if (!isStr(settings.currency)) settings.currency = "$";
  if (!isStr(settings.shopName)) settings.shopName = DEFAULT_SETTINGS.shopName;
  const products = Array.isArray(raw.products) ? raw.products.filter(validProduct) : base.products;
  const sales = Array.isArray(raw.sales) ? raw.sales.filter(validSale) : [];
  const held = Array.isArray(raw.held) ? raw.held.filter(h => h && Array.isArray(h.items)) : [];
  const categories = Array.isArray(raw.categories)
    ? [...new Set([...raw.categories.filter(isStr), ...products.map(p => p.category)])]
    : [...new Set(products.map(p => p.category))];
  return { schemaVersion: SCHEMA_VERSION, products, categories, sales, held, settings };
}

export function loadData() {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (!text) return defaults();
    return sanitize(JSON.parse(text));
  } catch (err) {
    console.warn("Storage unavailable or corrupted, using defaults.", err);
    return defaults();
  }
}

// Returns true on success, false on quota/disabled storage errors.
export function saveData(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...data, schemaVersion: SCHEMA_VERSION }));
    return true;
  } catch (err) {
    console.error("Could not save data:", err);
    return false;
  }
}