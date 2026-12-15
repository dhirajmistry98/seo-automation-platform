/**
 * In-chat view (MCP Apps). One self-contained page that renders any tool's structured result as figures and
 * tables. It uses the official App client, inlined because the sandbox it runs in cannot load scripts.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const REPORT_WIDGET_URI = "ui://seo-studio/report.html";

/** Tools whose result is worth showing as a view in the chat. */
export const WIDGET_TOOLS = new Set([
  "get_search_console_performance", "get_search_opportunities", "inspect_urls",
  "get_google_analytics_overview", "get_google_analytics_traffic", "get_google_analytics_pages", "get_google_analytics_sources", "get_google_analytics_events",
  "get_google_analytics_conversions", "get_google_analytics_realtime", "get_google_analytics_demographics", "get_google_analytics_devices", "get_google_analytics_landing_pages",
  "get_audit_issues", "get_audit_pages", "list_saved_keywords", "get_rank_tracker", "run_rank_tracker", "get_business_reviews",
  "research_keywords", "get_domain_overview", "get_domain_keyword_suggestions", "get_ranked_keywords", "get_serp_results", "get_local_serp_results", "find_serp_competitors",
  "get_backlinks_profile", "search_local_businesses",
]);

const STYLE = `
:root{color-scheme:light dark;--line:#8884;--muted:#777;--card:#8881}
body{margin:0;padding:12px;font:13px/1.45 system-ui,sans-serif;background:transparent}
h2{font-size:14px;margin:0 0 8px}h3{font-size:12px;margin:14px 0 6px;color:var(--muted);text-transform:uppercase}
.stats{display:flex;flex-wrap:wrap;gap:8px}.stat{background:var(--card);border-radius:8px;padding:8px 12px}.stat b{display:block;font-size:17px}.stat span{color:var(--muted)}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:5px 8px;border-bottom:1px solid var(--line);max-width:320px;overflow-wrap:anywhere}th{color:var(--muted);font-weight:600}
p{color:var(--muted);margin:8px 0 0}`;

// Text is only ever set with textContent: rows come from websites and search results, which are untrusted.
const VIEW = `
const root = document.getElementById("root");
const el = (tag, text, cls) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (cls) node.className = cls; return node; };
const label = (key) => key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase());
const plain = (value) => value === null || value === undefined ? "—" : typeof value === "object" ? JSON.stringify(value).slice(0, 160) : typeof value === "number" ? value.toLocaleString() : String(value).slice(0, 300);
const HIDDEN = ["domain", "tool", "currency", "mode"];
function stats(entries) { const box = el("div", undefined, "stats"); for (const [key, value] of entries) { const card = el("div", undefined, "stat"); card.append(el("b", plain(value)), el("span", label(key))); box.append(card); } return box; }
function table(rows) {
  const keys = [...new Set(rows.slice(0, 20).flatMap((row) => Object.keys(row)))].slice(0, 7);
  const node = el("table"), head = el("tr"); for (const key of keys) head.append(el("th", label(key))); node.append(head);
  for (const row of rows.slice(0, 50)) { const tr = el("tr"); for (const key of keys) tr.append(el("td", plain(row[key]))); node.append(tr); }
  const wrap = el("div", undefined, "scroll"); wrap.append(node); return wrap;
}
function section(title, value, depth) {
  if (Array.isArray(value)) {
    if (!value.length) return;
    root.append(el("h3", label(title) + " (" + value.length + ")"));
    root.append(typeof value[0] === "object" && value[0] ? table(value) : el("div", value.map(plain).join(", ")));
    if (value.length > 50) root.append(el("p", "Showing the first 50 rows."));
  } else if (value && typeof value === "object" && depth < 3) {
    const simple = Object.entries(value).filter(([, item]) => item === null || typeof item !== "object");
    if (simple.length) { root.append(el("h3", label(title)), stats(simple)); }
    for (const [key, item] of Object.entries(value)) if (item && typeof item === "object") section(key, item, depth + 1);
  }
}
function render(data) {
  root.replaceChildren();
  if (!data) return root.append(el("p", "No data to show."));
  root.append(el("h2", data.domain ? "SEO Studio · " + data.domain : "SEO Studio"));
  if (data.confirmationRequired) root.append(stats([["estimated cost (USD)", data.estimatedCostUsd]]));
  const simple = Object.entries(data).filter(([key, value]) => (value === null || typeof value !== "object") && !HIDDEN.includes(key) && key !== "note" && key !== "confirmationRequired" && key !== "estimatedCostUsd");
  if (simple.length) root.append(stats(simple));
  for (const [key, value] of Object.entries(data)) if (value && typeof value === "object") section(key, value, 0);
  if (data.note) root.append(el("p", data.note));
}
const app = new App({ name: "SEO Studio report", version: "1.0.0" });
app.ontoolresult = (result) => {
  if (result.isError) { root.replaceChildren(el("p", result.content?.[0]?.text || "The tool could not finish.")); return; }
  render(result.structuredContent);
};
app.connect();`;

let cached: Promise<string> | undefined;

/** The App client is an ES module; its export list is rewritten into a local name the view can use. */
async function appClient() {
  const file = join(process.cwd(), "node_modules/@modelcontextprotocol/ext-apps/dist/src/app-with-deps.js");
  const source = await readFile(file, "utf8");
  const match = /export\s*\{([^}]*)\}\s*;?\s*$/.exec(source);
  const local = match?.[1].split(",").map((item) => item.trim().split(/\s+as\s+/)).find(([name, alias]) => (alias ?? name) === "App")?.[0];
  if (!match || !local) throw new Error("The MCP App client could not be read.");
  return `${source.slice(0, match.index)}\nconst App = ${local};`;
}

export function reportWidgetHtml() {
  cached ??= appClient().then((client) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SEO Studio report</title><style>${STYLE}</style></head><body><main id="root"><p>Waiting for data…</p></main><script type="module">${client.replace(/<\/script/gi, "<\\/script")}\n${VIEW}</script></body></html>`)
    .catch((error) => { cached = undefined; throw error; });
  return cached;
}
