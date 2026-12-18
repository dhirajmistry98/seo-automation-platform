/** Free backlink checking: the user brings the linking pages (Search Console or Bing export), we check each one live. */
import { sameSite } from "./toolbox.ts";
import { compareText } from "../compare.ts";

export const MAX_LINKS_PER_RUN = 200;
export const BATCH_SIZE = 10;
export const MAX_URL_LENGTH = 500;
export const MAX_STORED_LINKS = 2000;

export type BacklinkStatus = "live" | "missing" | "unreachable";
export type Backlink = {
  sourceUrl: string; sourceHost: string; status: BacklinkStatus; note: string;
  targetUrl: string; anchor: string; rel: string[]; follow: boolean; linkCount: number;
};

const hostOf = (url: string) => new URL(url).hostname.toLowerCase().replace(/^www\./, "");

/** Takes the first address on each line that is not on the user's own site, so CSV column order does not matter. */
export function parseLinkList(text: string, domain: string, max = MAX_LINKS_PER_RUN) {
  const links = new Set<string>();
  let skipped = 0;
  for (const line of text.split(/\r?\n/)) {
    const found = line.match(/https?:\/\/[^\s",;<>]+/gi);
    if (!found) continue;
    const external = found.find((value) => URL.canParse(value) && !sameSite(value, domain));
    const url = external ? new URL(external) : null;
    if (url) url.hash = "";
    if (!url || url.href.length > MAX_URL_LENGTH) { skipped++; continue; }
    links.add(url.href);
  }
  return { links: [...links].slice(0, max), total: links.size, skipped };
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (value: string) => value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, name: string) => {
  if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? whole;
  const code = name[1]?.toLowerCase() === "x" ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
});
function attribute(tag: string, name: string) {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i"));
  return match ? decode(match[1] ?? match[2] ?? match[3] ?? "").trim() : "";
}

/** Reads one linking page and reports the link to the user's site, if there is one. */
export function findBacklink(sourceUrl: string, finalUrl: string, html: string, domain: string, robotsHeader = ""): Backlink {
  const clean = html.replace(/<!--[\s\S]*?-->|<(script|style|template|noscript)\b[\s\S]*?<\/\1\s*>/gi, " ");
  const metaRobots = [...clean.matchAll(/<meta\b[^>]*>/gi)].filter(([tag]) => /^(robots|googlebot)$/i.test(attribute(tag, "name"))).map(([tag]) => attribute(tag, "content"));
  const pageRules = [robotsHeader, ...metaRobots].join(",").toLowerCase();
  const base = attribute(clean.match(/<base\b[^>]*>/i)?.[0] ?? "", "href");
  const resolveFrom = base && URL.canParse(base, finalUrl) ? new URL(base, finalUrl).href : finalUrl;
  const matches: { targetUrl: string; anchor: string; rel: string[] }[] = [];
  for (const [, tag, inner] of clean.matchAll(/(<a\b(?:"[^"]*"|'[^']*'|[^'">])*>)([\s\S]*?)<\/a\s*>/gi)) {
    const href = attribute(tag, "href");
    if (!href || !URL.canParse(href, resolveFrom)) continue;
    const target = new URL(href, resolveFrom).href;
    if (!sameSite(target, domain)) continue;
    const text = decode(inner.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
    const alt = attribute(inner.match(/<img\b[^>]*>/i)?.[0] ?? "", "alt");
    matches.push({ targetUrl: target, anchor: (text || (alt ? `Image: ${alt}` : "")).slice(0, 200), rel: attribute(tag, "rel").toLowerCase().split(/\s+/).filter((v) => ["nofollow", "sponsored", "ugc"].includes(v)) });
  }
  const source = { sourceUrl, sourceHost: hostOf(sourceUrl) };
  if (!matches.length) return { ...source, status: "missing", note: "No link to your site in the page's HTML.", targetUrl: "", anchor: "", rel: [], follow: false, linkCount: 0 };
  const pageNofollow = /\b(nofollow|none)\b/.test(pageRules);
  // Report the strongest link: a followed one if the page has any.
  const best = matches.find((match) => !match.rel.length) ?? matches[0];
  const note = /\b(noindex|none)\b/.test(pageRules) ? "The linking page asks search engines not to index it." : pageNofollow ? "The linking page marks all its links nofollow." : "";
  return { ...source, status: "live", note, ...best, follow: !pageNofollow && !best.rel.length, linkCount: matches.length };
}

type Fetched = { response: Response; finalUrl: string; body: string };

export async function checkBacklink(sourceUrl: string, domain: string, get: (url: string) => Promise<Fetched>): Promise<Backlink> {
  const unreachable = (note: string): Backlink => ({ sourceUrl, sourceHost: hostOf(sourceUrl), status: "unreachable", note, targetUrl: "", anchor: "", rel: [], follow: false, linkCount: 0 });
  let page: Fetched;
  try { page = await get(sourceUrl); } catch { return unreachable("The page could not be opened."); }
  const { status, headers } = page.response;
  if (status === 404 || status === 410) return { ...unreachable(`The linking page no longer exists (${status}).`), status: "missing" };
  if (!page.response.ok) return unreachable(`The page answered with status ${status}.`);
  if (!/text\/html|application\/xhtml\+xml/i.test(headers.get("content-type") ?? "")) return unreachable("The address is not a web page.");
  return findBacklink(sourceUrl, page.finalUrl, page.body, domain, headers.get("x-robots-tag") ?? "");
}

export function summarizeBacklinks(links: Backlink[]) {
  const live = links.filter((link) => link.status === "live");
  const count = (values: string[]) => [...values.reduce((map, value) => map.set(value, (map.get(value) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1] || compareText(a[0], b[0]));
  return {
    checked: links.length, live: live.length,
    missing: links.filter((link) => link.status === "missing").length,
    unreachable: links.filter((link) => link.status === "unreachable").length,
    follow: live.filter((link) => link.follow).length,
    domains: count(live.map((link) => link.sourceHost)),
    anchors: count(live.map((link) => link.anchor || "(no text)")),
  };
}

export function backlinksCsv(links: Backlink[]) {
  // A leading =, +, - or @ would run as a formula in spreadsheet apps.
  const cell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;
  const rows = links.map((l) => [l.sourceUrl, l.status, l.targetUrl, l.anchor, l.status === "live" ? (l.follow ? "follow" : "nofollow") : "", l.rel.join(" "), l.note].map(cell).join(","));
  return ["Linking page,Status,Target page,Link text,Type,Rel,Note", ...rows].join("\n");
}
