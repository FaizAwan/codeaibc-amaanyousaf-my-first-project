// Hash routing with per-view title, description and a single h1.
const ROUTES = {
  sell: { title: "Sell · POS Studio", description: "Ring up sales, apply discounts, take payment and print receipts." },
  products: { title: "Products · POS Studio", description: "Manage products, stock levels, prices and CSV import or export." },
  reports: { title: "Reports · POS Studio", description: "Daily sales totals, order history and exportable sales reports." },
  settings: { title: "Settings · POS Studio", description: "Shop details, tax rate, low-stock threshold and data backup." }
};

export function currentRoute() {
  const r = location.hash.replace(/^#/, "");
  return ROUTES[r] ? r : "sell";
}

export function applyMeta(route) {
  const meta = ROUTES[route];
  document.title = meta.title;
  document.querySelector('meta[name="description"]').setAttribute("content", meta.description);
  document.querySelector('meta[property="og:title"]').setAttribute("content", meta.title);
  document.querySelector('meta[property="og:description"]').setAttribute("content", meta.description);
  document.querySelector('meta[name="twitter:title"]').setAttribute("content", meta.title);
  const canonical = document.querySelector('link[rel="canonical"]');
  canonical.setAttribute("href", `index.html#${route}`);
}

export function onRouteChange(handler) {
  const run = () => handler(currentRoute());
  window.addEventListener("hashchange", run);
  if (!location.hash) history.replaceState(null, "", "#sell");
  run();
}

export function navigate(route) {
  if (location.hash !== `#${route}`) location.hash = route;
}