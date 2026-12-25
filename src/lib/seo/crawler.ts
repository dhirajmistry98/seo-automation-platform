import { Agent } from "undici";
import type { AuditedPage } from "./audit";
import { addCrossPageIssues, auditHtml, getPageHealthScore } from "./audit";
import { assertPublicUrl, createPinnedLookup, resolvePublicUrl } from "./url-security";
import { addSiteChecks, type RedirectHop } from "./audit-checks/site";
import { addExternalLinkChecks, addImageChecks } from "./audit-checks/external-links";
import { issue } from "./audit-checks/issue";
import { AI_SEARCH_CRAWLERS, robotsHomepagePolicy, type SearchCrawlerAccess } from "./search-access";
export { assertPublicUrl } from "./url-security";

const timeoutMs = 8_000;
const maxResponseBytes = 2_000_000;
const userAgent = "SeoStudioBot/1.0";

export function seoCrawlPageLimit() {
  const configured = Number.parseInt(process.env.SEO_CRAWL_MAX_PAGES || "100", 10);
  return Number.isInteger(configured) ? Math.max(10, Math.min(250, configured)) : 100;
}
export class CrawlCancelledError extends Error {
  constructor() { super("The crawl was cancelled."); this.name = "CrawlCancelledError"; }
}
export type CrawlProgress = { pagesScanned: number; pagesAttempted: number; pagesQueued: number; failedPages: number; skippedByRobots: number; maxPages: number };
type CrawlOptions = { /** Applies approved script changes to a fetched page, so the audit sees what a browser running the SEO Studio script sees. */ renderHtml?: (url: string, html: string) => string; sitemapUrl?: string; robotsUrl?: string; primaryKeywords?: string[]; excludedChecks?: string[]; checkExternalLinks?: boolean; shouldCancel?: () => boolean | Promise<boolean>; onProgress?: (progress: CrawlProgress) => void | Promise<void> };

/** Links that add to a cart or wishlist are actions, not pages. */
const ACTION_URL = /[?&](add-to-cart|add-to-wishlist|add_to_wishlist|remove_item|add-to-compare|action=yith)/i;

function canonicalCrawlUrl(value: string) {
  const parsed = new URL(value);
  parsed.hash = "";
  for (const key of [...parsed.searchParams.keys()]) if (/^(utm_.+|gclid|fbclid|msclkid|mc_cid|mc_eid)$/i.test(key)) parsed.searchParams.delete(key);
  parsed.searchParams.sort();
  return parsed.href;
}

async function readLimited(response: Response) {
  const declaredSize = Number(response.headers.get("content-length") || 0);
  if (declaredSize > maxResponseBytes) throw new Error("Page is larger than the crawl limit.");
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maxResponseBytes) { await reader.cancel(); throw new Error("Page is larger than the crawl limit."); }
    chunks.push(value);
  }
  const joined = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { joined.set(chunk, offset); offset += chunk.length; }
  return new TextDecoder().decode(joined);
}

/**
 * GET (or HEAD) a public URL with DNS pinned per hop and every redirect re-validated (SSRF-safe).
 * `hops` lists each redirect followed; `loop` is set when a redirect leads back to an address already visited
 * or the redirect limit is reached.
 */
export async function safeGet(startUrl: string, options: { method?: "GET" | "HEAD"; timeout?: number } = {}) {
  let url = startUrl;
  const hops: RedirectHop[] = [];
  for (let redirects = 0; redirects <= 5; redirects++) {
    const validated = await resolvePublicUrl(url);
    const dispatcher = new Agent({ connect: { lookup: createPinnedLookup(validated.url.hostname, validated.addresses) } });
    try {
      const response = await fetch(url, {
        method: options.method ?? "GET",
        redirect: "manual",
        headers: { "user-agent": userAgent, accept: "text/html,application/xhtml+xml,application/xml,text/plain;q=0.8,*/*;q=0.2" },
        signal: AbortSignal.timeout(options.timeout ?? timeoutMs),
        cache: "no-store",
        dispatcher,
      } as RequestInit & { dispatcher: Agent });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location");
        await response.body?.cancel();
        await dispatcher.close();
        if (!location) return { response, finalUrl: url, body: "", hops, loop: false };
        hops.push({ url, status: response.status });
        const next = new URL(location, url).href;
        if (redirects === 5 || next === startUrl || hops.some((hop) => hop.url === next)) return { response, finalUrl: next, body: "", hops, loop: true };
        url = next;
        continue;
      }
      const body = options.method === "HEAD" ? "" : await readLimited(response);
      await dispatcher.close();
      return { response, finalUrl: url, body, hops, loop: false };
    } catch (error) {
      await dispatcher.destroy();
      throw error;
    }
  }
  throw new Error("Too many redirects.");
}

export async function fetchPublicHtml(value: string, expectedDomain: string) {
  const start = await assertPublicUrl(value);
  const normalizeHost = (host: string) => host.toLowerCase().replace(/^www\./, "");
  if (normalizeHost(start.hostname) !== normalizeHost(expectedDomain)) throw new Error("Verification URL must use this website's domain.");
  const result = await safeGet(start.href);
  const final = new URL(result.finalUrl);
  if (normalizeHost(final.hostname) !== normalizeHost(expectedDomain)) throw new Error("The website redirected verification to another domain.");
  if (!result.response.ok || !/text\/html|application\/xhtml\+xml/i.test(result.response.headers.get("content-type") ?? "")) throw new Error("The website did not return a public HTML page.");
  return { html: result.body, finalUrl: result.finalUrl, headers: result.response.headers };
}

function robotsAllows(robots: string, path: string) {
  let active = false;
  const rules: Array<{ allow: boolean; path: string }> = [];
  for (const rawLine of robots.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const key = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (key === "user-agent") active = value === "*" || /seostudiobot/i.test(value);
    else if (active && (key === "allow" || key === "disallow") && value) rules.push({ allow: key === "allow", path: value });
  }
  const matching = rules.filter((rule) => path.startsWith(rule.path)).sort((a, b) => b.path.length - a.path.length)[0];
  return !matching || matching.allow;
}

export async function crawlAndAudit(startUrl: string, requestedMaxPages = 25, config: CrawlOptions = {}): Promise<{ pages: AuditedPage[]; skippedByRobots: number; failedPages: number; searchAccess: SearchCrawlerAccess }> {
  const first = await assertPublicUrl(startUrl);
  const origin = first.origin;
  const cap = Math.max(1, Math.min(seoCrawlPageLimit(), Math.floor(requestedMaxPages)));
  let robots = "";
  let robotsStatusCode: number | null = null;
  let robotsAvailable = false;
  let sitemapLocations: string[] = [];
  const sitemapUrls: string[] = [];
  const sitemapSeeds: string[] = [];
  let sitemapFound = false;
  let crawlDelayMs = 500;
  try {
    const result = await safeGet(config.robotsUrl || `${origin}/robots.txt`);
    robotsStatusCode = result.response.status;
    robotsAvailable = result.response.ok;
    if (result.response.ok) {
      robots = result.body;
      sitemapLocations = [...result.body.matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1]).slice(0, 5);
      const delay = [...result.body.matchAll(/^\s*crawl-delay:\s*(\d+(?:\.\d+)?)/gim)].map((m) => Number(m[1])).find((value) => Number.isFinite(value));
      if (delay !== undefined) crawlDelayMs = Math.max(crawlDelayMs, Math.min(10_000, delay * 1000));
    }
  } catch { /* A missing or unavailable robots file does not prevent crawling. */ }
  let llmsStatus: SearchCrawlerAccess["llmsTxt"]["status"] = "unavailable";
  let llmsStatusCode: number | null = null;
  let llmsBytes: number | null = null;
  try {
    const llms = await safeGet(new URL("/llms.txt", origin).href);
    llmsStatusCode = llms.response.status;
    llmsBytes = new TextEncoder().encode(llms.body).byteLength;
    llmsStatus = llms.response.ok ? "available" : llms.response.status === 404 ? "not_found" : "unavailable";
  } catch { llmsStatus = "unavailable"; }
  const searchAccess: SearchCrawlerAccess = {
    robotsTxt: { available: robotsAvailable, statusCode: robotsStatusCode },
    bots: Object.fromEntries(AI_SEARCH_CRAWLERS.map((name) => [name, robotsAvailable ? robotsHomepagePolicy(robots, name) : "unknown"])) as SearchCrawlerAccess["bots"],
    llmsTxt: { status: llmsStatus, statusCode: llmsStatusCode, bytes: llmsBytes },
  };
  sitemapLocations.unshift(config.sitemapUrl || `${origin}/sitemap.xml`);
  const queue = [canonicalCrawlUrl(first.href)];
  const discovered = new Set(queue);
  const addToQueue = (url: string) => {
    try {
      const canonical = canonicalCrawlUrl(url);
      if (ACTION_URL.test(canonical) || new URL(canonical).origin !== origin || discovered.has(canonical) || discovered.size >= cap * 8) return;
      discovered.add(canonical);
      queue.push(canonical);
    } catch { /* Invalid discovered links are ignored. */ }
  };
  const reportProgress = async (pagesAttempted: number, failedPages: number, skipped: number) => config.onProgress?.({ pagesScanned: pages.length, pagesAttempted, pagesQueued: queue.length, failedPages, skippedByRobots: skipped, maxPages: cap });
  for (const sitemapUrl of sitemapLocations) {
    try {
      const sitemap = await safeGet(sitemapUrl);
      if (sitemap.response.ok && /<(urlset|sitemapindex)\b/i.test(sitemap.body)) {
        sitemapFound = true;
        const entries = [...sitemap.body.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/gi)].map((m) => m[1].trim()).filter((entry) => {
          try { return new URL(entry).origin === origin; } catch { return false; }
        });
        // The crawl may be small (the SEO checker reads one page), but "is this page listed?" needs every entry.
        const nested = entries.filter((entry) => /\.xml(?:$|\?)/i.test(entry)).slice(0, 3);
        for (const [index, entry] of entries.filter((entry) => !nested.includes(entry)).slice(0, 50_000).entries()) { sitemapUrls.push(entry); if (index < cap) sitemapSeeds.push(entry); }
        for (const nestedUrl of nested) {
          const nestedMap = await safeGet(nestedUrl);
          if (nestedMap.response.ok) for (const entry of [...nestedMap.body.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/gi)].map((m) => m[1].trim()).slice(0, 50_000).entries()) { sitemapUrls.push(entry[1]); if (entry[0] < cap * 4) sitemapSeeds.push(entry[1]); }
        }
      }
    } catch { /* Continue with discovered links. */ }
  }
  // Scan the home page, then follow links (menus first). The sitemap fills any room left over, so a
  // long blog sitemap cannot push products and categories out of a limited crawl.
  const firstUrl = queue[0];
  let sitemapSeeded = false;
  const seedSitemap = () => {
    if (sitemapSeeded) return;
    sitemapSeeded = true;
    for (const url of sitemapSeeds) addToQueue(url);
  };
  const visited = new Set<string>();
  const pages: AuditedPage[] = [];
  let skippedByRobots = 0;
  let pagesAttempted = 0;
  let failedPages = 0;
  await reportProgress(pagesAttempted, failedPages, skippedByRobots);
  while (pages.length < cap && pagesAttempted < cap * 2) {
    if (!queue.length) { if (sitemapSeeded) break; seedSitemap(); continue; }
    if (await config.shouldCancel?.()) throw new CrawlCancelledError();
    const url = queue.shift()!;
    let parsed: URL;
    try { parsed = await assertPublicUrl(url); } catch { continue; }
    const canonicalUrl = canonicalCrawlUrl(`${parsed.origin}${parsed.pathname}${parsed.search}`);
    if (visited.has(canonicalUrl) || parsed.origin !== origin) continue;
    visited.add(canonicalUrl);
    if (!robotsAllows(robots, `${parsed.pathname}${parsed.search}`)) { skippedByRobots++; continue; }
    try {
      if (pages.length) await new Promise((resolve) => setTimeout(resolve, crawlDelayMs));
      if (await config.shouldCancel?.()) throw new CrawlCancelledError();
      pagesAttempted++;
      const result = await safeGet(canonicalUrl);
      const status = result.response.status;
      // A rate limit says nothing about the page, so it is a failed attempt rather than a site error.
      if (status === 429) { failedPages++; continue; }
      if (result.loop) {
        const looped = auditHtml(canonicalUrl, result.finalUrl, status, "", result.response.headers);
        looped.redirectChain = result.hops;
        looped.issues = [issue("technical.redirect_loop", "Redirect loop", "critical", "The URL keeps redirecting and never reaches a page, so neither visitors nor search engines can open it.", "Fix the redirect rules so the URL ends on one working page.", result.hops.map((hop) => `${hop.url} (${hop.status})`).join(" → ").slice(0, 600))];
        pages.push(looped);
        continue;
      }
      // Error responses are kept whatever their type, or broken URLs never appear as errors.
      if (status < 400 && !/text\/html|application\/xhtml\+xml/i.test(result.response.headers.get("content-type") ?? "")) continue;
      const page = auditHtml(canonicalUrl, result.finalUrl, result.response.status, config.renderHtml && status < 400 ? config.renderHtml(result.finalUrl, result.body) : result.body, result.response.headers, { primaryKeywords: config.primaryKeywords });
      page.redirectChain = result.hops;
      // A redirect to a page already audited is recorded as a redirect only, so its problems are not counted twice.
      const finalKey = canonicalCrawlUrl(result.finalUrl);
      if (result.hops.length && finalKey !== canonicalUrl && visited.has(finalKey)) Object.assign(page, { title: "", description: "", content: undefined, internalLinks: [], externalLinks: [], navigationLinks: [], images: [], structuredData: [], hreflang: [], issues: [] });
      visited.add(finalKey);
      pages.push(page);
      if (canonicalUrl === firstUrl) {
        for (const link of page.navigationLinks ?? []) addToQueue(link);
      }
      for (const link of page.internalLinks) if (queue.length < cap * 4) addToQueue(link);
    } catch (error) {
      if (error instanceof CrawlCancelledError) throw error;
      failedPages++;
      if (pages.length === 0 && !sitemapSeeds.length) throw error;
    } finally {
      await reportProgress(pagesAttempted, failedPages, skippedByRobots);
    }
  }
  addCrossPageIssues(pages);
  addSiteChecks(pages, { robotsFound: robotsAvailable, sitemapFound, sitemapUrls });
  if (config.checkExternalLinks !== false) {
    // External links and images share a short time budget so a slow third-party site cannot stall the audit.
    const deadline = Date.now() + 60_000;
    const stop = () => Date.now() > deadline;
    await addExternalLinkChecks(pages, linkStatus, stop);
    await addImageChecks(pages, linkStatus, stop);
  }
  excludeChecks(pages, config.excludedChecks);
  for (const page of pages) page.healthScore = getPageHealthScore(page);
  return { pages, skippedByRobots, failedPages, searchAccess };
}

/** Status of an external link: HEAD first; any error answer is confirmed with GET, because some servers (Google help) answer 404 to HEAD only. */
export async function linkStatus(url: string) {
  try {
    const head = await safeGet(url, { method: "HEAD", timeout: 6_000 });
    if (head.response.status < 400) return { status: head.loop ? null : head.response.status, finalUrl: head.finalUrl, redirects: head.hops.length };
    const get = await safeGet(url, { timeout: 6_000 });
    return { status: get.loop ? null : get.response.status, finalUrl: get.finalUrl, redirects: get.hops.length };
  } catch { return { status: null }; }
}

/** Removes findings for checks the website owner switched off. */
export function excludeChecks(pages: AuditedPage[], excluded: string[] = []) {
  if (!excluded.length) return;
  const off = new Set(excluded);
  for (const page of pages) page.issues = page.issues.filter((item) => !off.has(item.ruleId));
}
