/**
 * The SEO Studio script: one line the user pastes into the head of any website (Shopify, Wix, Squarespace, Webflow,
 * hand-built, anything). It applies the changes the user approved, per page, when the page loads: title, meta
 * description, canonical, robots, structured data and image alt text. Nothing is stored on the site itself, so
 * removing the line (or rolling a change back) undoes it.
 *
 * Limits, stated plainly everywhere the user can see them: the script runs in the browser. Google renders JavaScript and
 * reads these changes, but some other crawlers (some AI and social-preview bots) read only the raw HTML. Redirects,
 * robots.txt, the sitemap and body copy cannot be changed this way.
 */
import { randomBytes } from "node:crypto";
import type { Db, Document } from "mongodb";
import { fetchPublicHtml } from "@/lib/seo/crawler";
import type { ChangeKind } from "./guides";
import type { Site } from "./proposals";

export const OVERRIDES = "seo_snippet_overrides";
/** The kinds of change the script can apply. */
export const SCRIPT_KINDS: readonly ChangeKind[] = ["meta_title", "meta_description", "canonical", "robots", "schema", "alt_text"];
export const scriptCan = (kind: unknown) => SCRIPT_KINDS.includes(kind as ChangeKind);

export type Overrides = { title?: string; description?: string; canonical?: string; robots?: string; schema?: string[]; alt?: Record<string, string> };
type Field = "title" | "description" | "canonical" | "robots" | "schema";
const FIELD: Partial<Record<ChangeKind, Field>> = { meta_title: "title", meta_description: "description", canonical: "canonical", robots: "robots", schema: "schema" };
const scope = (site: Site) => ({ organizationId: site.organizationId, websiteDomain: site.domain });

/** The page a change belongs to: its path without the query string or a trailing slash. */
export function pathKey(url: string) {
  try { return new URL(url).pathname.replace(/\/+$/, "") || "/"; } catch { return ""; }
}

export const scriptTag = (origin: string, key: string) => `<script src="${origin.replace(/\/+$/, "")}/api/public/snippet/${key}" async></script>`;

/** Creates the site's public script key on first use. The key only selects which approved changes the script applies; it is not a secret. */
export async function ensureKey(db: Db, site: Site) {
  if (typeof site.snippetKey === "string" && site.snippetKey) return site.snippetKey;
  const key = randomBytes(16).toString("hex");
  const res = await db.collection("websites").updateOne({ _id: site._id, snippetKey: { $exists: false } }, { $set: { snippetKey: key, snippetCreatedAt: new Date() } });
  if (res.matchedCount) return key;
  return String((await db.collection("websites").findOne({ _id: site._id }, { projection: { snippetKey: 1 } }))?.snippetKey ?? key);
}

/** Every approved change for the site, keyed by page path. */
export async function loadOverrides(db: Db, site: Site) {
  const rows = await db.collection(OVERRIDES).find(scope(site), { projection: { pathKey: 1, fields: 1 } }).limit(2000).toArray();
  const out: Record<string, Overrides> = {};
  for (const row of rows) {
    const f = (row.fields ?? {}) as Document;
    const o: Overrides = {};
    for (const field of ["title", "description", "canonical", "robots"] as const) if (typeof f[field] === "string") o[field] = f[field];
    if (Array.isArray(f.schema) && f.schema.length) o.schema = f.schema.filter((item: unknown): item is string => typeof item === "string");
    if (Array.isArray(f.alt) && f.alt.length) o.alt = Object.fromEntries(f.alt.flatMap((item: Document) => (typeof item?.src === "string" && typeof item?.alt === "string" ? [[item.src, item.alt]] : [])));
    if (Object.keys(o).length) out[String(row.pathKey)] = o;
  }
  return out;
}

const embed = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

/** The JavaScript served to the website. It only sets values with DOM methods and never builds HTML from them. */
export function buildScript(map: Record<string, Overrides>) {
  return `(function(){try{var D=${embed(map)};var k=location.pathname.replace(/\\/+$/,"")||"/";var o=D[k];if(!o)return;var d=document,h=d.head||d.documentElement;
function m(n,v){var e=d.querySelector('meta[name="'+n+'"]');if(!e){e=d.createElement("meta");e.setAttribute("name",n);h.appendChild(e)}e.setAttribute("content",v)}
if(o.title!=null)d.title=o.title;if(o.description!=null)m("description",o.description);if(o.robots!=null)m("robots",o.robots);
if(o.canonical){var l=d.querySelector('link[rel="canonical"]');if(!l){l=d.createElement("link");l.setAttribute("rel","canonical");h.appendChild(l)}l.setAttribute("href",o.canonical)}
if(o.schema)for(var i=0;i<o.schema.length;i++){var s=d.createElement("script");s.type="application/ld+json";s.setAttribute("data-seo-studio","1");s.text=o.schema[i];h.appendChild(s)}
function a(){if(!o.alt)return;var im=d.images;for(var j=0;j<im.length;j++){var src=im[j].getAttribute("src")||"";for(var x in o.alt){if(src.indexOf(x)>-1)im[j].setAttribute("alt",o.alt[x])}}}
a();d.addEventListener("DOMContentLoaded",a)}catch(e){}})();`;
}

const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const tagWith = (html: string, tag: "meta" | "link", test: RegExp) => [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>`, "gi"))].map((m) => m[0]).find((t) => test.test(t));

/**
 * What a crawler that runs the script sees: the same changes applied to the raw HTML. Audits and live checks use it so
 * "resolved" means resolved for the visitors and for Google, not for a crawler that skips JavaScript.
 */
export function patchHtml(html: string, o: Overrides) {
  let out = html;
  const intoHead = (snippet: string) => { out = /<\/head\s*>/i.test(out) ? out.replace(/<\/head\s*>/i, `${snippet}</head>`) : `${snippet}${out}`; };
  if (o.title != null) out = /<title\b[^>]*>[\s\S]*?<\/title\s*>/i.test(out) ? out.replace(/<title\b[^>]*>[\s\S]*?<\/title\s*>/i, () => `<title>${esc(o.title!)}</title>`) : (intoHead(`<title>${esc(o.title)}</title>`), out);
  const setMeta = (name: string, value: string) => {
    const old = tagWith(out, "meta", new RegExp(`\\bname\\s*=\\s*["']?${name}\\b`, "i"));
    const next = `<meta name="${name}" content="${esc(value)}">`;
    if (old) out = out.replace(old, () => next); else intoHead(next);
  };
  if (o.description != null) setMeta("description", o.description);
  if (o.robots != null) setMeta("robots", o.robots);
  if (o.canonical) {
    const old = tagWith(out, "link", /\brel\s*=\s*["']?canonical\b/i);
    const next = `<link rel="canonical" href="${esc(o.canonical)}">`;
    if (old) out = out.replace(old, () => next); else intoHead(next);
  }
  for (const json of o.schema ?? []) intoHead(`<script type="application/ld+json">${json.replace(/<\/script/gi, "<\\/script")}</script>`);
  for (const [src, alt] of Object.entries(o.alt ?? {})) {
    out = out.replace(/<img\b[^>]*>/gi, (tag) => {
      if (!tag.includes(src)) return tag;
      return /\balt\s*=/i.test(tag) ? tag.replace(/\balt\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, () => `alt="${esc(alt)}"`) : tag.replace(/<img\b/i, () => `<img alt="${esc(alt)}"`);
    });
  }
  return out;
}

/** For the crawler: patches each page with the site's approved changes, or undefined when the script is not installed. */
export async function scriptRenderer(db: Db, site: Site) {
  if (!site.snippetInstalledAt) return undefined;
  const map = await loadOverrides(db, site);
  if (!Object.keys(map).length) return undefined;
  return (url: string, html: string) => { const o = map[pathKey(url)]; return o ? patchHtml(html, o) : html; };
}

/** Records a change for one page. Returns the value it replaced, so a rollback can put it back. */
export async function setOverride(db: Db, site: Site, url: string, kind: ChangeKind, value: unknown) {
  const key = pathKey(url);
  if (!key) throw new Error("The change needs a page URL.");
  const now = new Date();
  const col = db.collection(OVERRIDES);
  const filter = { ...scope(site), pathKey: key };
  const existing = await col.findOne(filter, { projection: { fields: 1 } });
  const f = (existing?.fields ?? {}) as Document;
  if (kind === "alt_text") {
    const v = value as { src?: unknown; alt?: unknown };
    if (typeof v?.src !== "string" || typeof v?.alt !== "string" || !v.src || v.src.length > 500) throw new Error("Image alt text needs after: { src, alt }, where src is part of the image address.");
    const previous = (Array.isArray(f.alt) ? f.alt : []).find((item: Document) => item?.src === v.src)?.alt ?? null;
    await col.updateOne(filter, { $pull: { "fields.alt": { src: v.src } } as never });
    await col.updateOne(filter, { $set: { updatedAt: now }, $setOnInsert: { ...scope(site), pathKey: key, createdAt: now }, $push: { "fields.alt": { src: v.src, alt: v.alt.slice(0, 500) } } as never }, { upsert: true });
    return { previous };
  }
  const field = FIELD[kind];
  if (!field) throw new Error("The SEO Studio script cannot apply this kind of change.");
  const previous = field === "schema" ? (Array.isArray(f.schema) ? f.schema : null) : (typeof f[field] === "string" ? f[field] : null);
  const stored = field === "schema" ? [String(value)] : String(value);
  await col.updateOne(filter, { $set: { [`fields.${field}`]: stored, updatedAt: now }, $setOnInsert: { ...scope(site), pathKey: key, createdAt: now } }, { upsert: true });
  return { previous };
}

/** Undoes setOverride: restores the previous value, or removes the change when there was none. */
export async function revertOverride(db: Db, site: Site, url: string, kind: ChangeKind, after: unknown, previous: unknown) {
  const key = pathKey(url);
  const col = db.collection(OVERRIDES);
  const filter = { ...scope(site), pathKey: key };
  const now = new Date();
  if (kind === "alt_text") {
    const src = (after as { src?: string })?.src;
    await col.updateOne(filter, { $pull: { "fields.alt": { src } } as never });
    if (typeof previous === "string") await col.updateOne(filter, { $set: { updatedAt: now }, $push: { "fields.alt": { src, alt: previous } } as never });
    return;
  }
  const field = FIELD[kind];
  if (!field) return;
  if (previous === null || previous === undefined) await col.updateOne(filter, { $unset: { [`fields.${field}`]: "" } });
  else await col.updateOne(filter, { $set: { [`fields.${field}`]: previous, updatedAt: now } });
}

/** Looks for the script on the site's own home page, and records whether it is installed. */
export async function checkInstalled(db: Db, site: Site) {
  const key = await ensureKey(db, site);
  const now = new Date();
  try {
    const page = await fetchPublicHtml(String(site.url), String(site.domain));
    const installed = page.html.includes(`/api/public/snippet/${key}`);
    if (installed) await db.collection("websites").updateOne({ _id: site._id }, { $set: { snippetInstalledAt: site.snippetInstalledAt ?? now, snippetCheckedAt: now } });
    else await db.collection("websites").updateOne({ _id: site._id }, { $unset: { snippetInstalledAt: "" } });
    return { installed, checkedAt: now, error: undefined as string | undefined };
  } catch (error) {
    return { installed: Boolean(site.snippetInstalledAt), checkedAt: now, error: error instanceof Error ? error.message.slice(0, 200) : "The home page could not be read." };
  }
}
