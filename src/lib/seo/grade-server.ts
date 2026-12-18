/** Collects the pages to grade: the entered page, then pages it links to and pages in the sitemap. */
import { safeGet } from "./crawler";
import { comparableUrl, parseRobots, parseSitemap, sameSite, testRobots } from "./toolbox";
import { gradeWebsite, type CrawledPage } from "./grade";

export const MAX_PAGES = 100;
/** An error whose message is safe to show to the user. */
export class GradeError extends Error {}

/** Gateway errors that usually clear on their own: one retry stops a passing blip from changing which pages are graded. */
const TRANSIENT_STATUS = new Set([502, 503, 504]);
const SKIP = /\.(png|jpe?g|gif|webp|svg|ico|pdf|zip|mp4|mp3|css|js|json|xml|txt|docx?|xlsx?)$/i;

export async function gradeSite(startUrl: string, requested: number, get: typeof safeGet = safeGet, deadline = Date.now() + 48_000) {
  const limit = Math.min(MAX_PAGES, Math.max(1, Math.floor(requested) || 1));
  async function fetchPage(url: string) {
    const started = Date.now();
    const result = await get(url);
    return { ...result, ms: Date.now() - started };
  }
  /** Sub-pages get one retry on a network error or gateway error, so the same site grades the same way run after run. */
  async function fetchWithRetry(url: string) {
    for (let attempt = 0; ; attempt++) {
      try {
        const result = await fetchPage(url);
        if (attempt === 0 && TRANSIENT_STATUS.has(result.response.status)) continue;
        return result;
      } catch (error) {
        if (attempt === 1 || (error instanceof Error && /larger than/i.test(error.message))) throw error;
      }
    }
  }
  const first = await fetchPage(startUrl).catch((error) => {
    if (error instanceof Error && /larger than/i.test(error.message)) throw new GradeError("That page is too large to check.");
    throw new GradeError("The website could not be reached. Check the address and that it is public.");
  });
  const isHtml = (response: Response) => /text\/html|application\/xhtml/i.test(response.headers.get("content-type") ?? "");
  if (!first.response.ok) throw new GradeError(`The page answered ${first.response.status}, so it cannot be graded. The website may be blocking automated visits.`);
  if (!isHtml(first.response)) throw new GradeError("That address is not a web page.");
  const toPage = (result: typeof first): CrawledPage => ({ url: result.finalUrl, status: result.response.status, html: result.body, headers: Object.fromEntries(result.response.headers), ms: result.ms });
  const origin = new URL(first.finalUrl).origin;
  const domain = new URL(first.finalUrl).hostname.replace(/^www\./, "");

  // null means the file could not be read, which is different from not existing.
  const robotsResult = await get(`${origin}/robots.txt`).catch(() => null);
  const robotsText = robotsResult?.response.ok && !isHtml(robotsResult.response) ? robotsResult.body : "";
  const robotsTxt = !robotsResult ? null : robotsText ? true : [200, 404, 410].includes(robotsResult.response.status) ? false : null;
  const llmsResult = await get(`${origin}/llms.txt`).catch(() => null);
  const llmsTxt = !llmsResult ? null : llmsResult.response.ok && !isHtml(llmsResult.response) && llmsResult.body.trim().length > 0 ? true : [200, 404, 410].includes(llmsResult.response.status) ? false : null;
  // Only a robots.txt that was read can say that AI crawlers are blocked.
  const aiBlocked = robotsTxt === null ? null : robotsText ? ["GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended", "CCBot"].filter((agent) => !testRobots(robotsText, agent, "/").allowed) : [];
  const listed = parseRobots(robotsText).sitemaps[0] || `${origin}/sitemap.xml`;
  const sitemapResult = await get(listed).catch(() => null);
  const parsed = sitemapResult?.response.ok ? parseSitemap(sitemapResult.body) : null;
  const sitemap = !sitemapResult ? null : parsed?.valid ? true : [200, 404, 410].includes(sitemapResult.response.status) ? false : null;
  let sitemapUrls = parsed?.valid ? parsed.entries.map((entry) => entry.loc) : [];
  if (parsed?.isIndex && sitemapUrls.length && limit > 1) {
    const child = await get(sitemapUrls[0]).catch(() => null);
    sitemapUrls = child?.response.ok ? parseSitemap(child.body).entries.map((entry) => entry.loc) : [];
  }

  const pages = [toPage(first)];
  const seen = new Set([comparableUrl(startUrl), comparableUrl(first.finalUrl)]);
  const found = new Set(seen);
  const queue: string[] = [];
  const broken: Array<{ url: string; status: number }> = [];
  /** Pages that could not be fetched at all (after a retry), so a missing page is reported instead of silently skipped. */
  const unreachable: string[] = [];
  let blocked = 0;
  function discover(values: string[], base: string) {
    for (const value of values) {
      let url: URL;
      try { url = new URL(value.replace(/&amp;/g, "&"), base); } catch { continue; }
      url.hash = "";
      if (!sameSite(url.href, domain) || SKIP.test(url.pathname)) continue;
      const key = comparableUrl(url.href);
      if (found.has(key) || found.size > 2000) continue;
      found.add(key);
      if (testRobots(robotsText, "SeoStudioBot", url.pathname + url.search).allowed) queue.push(url.href); else blocked++;
    }
  }
  const hrefs = (html: string) => [...html.matchAll(/<a\b[^>]*?\shref\s*=\s*(?:"([^"#]*)|'([^'#]*))/gi)].map((match) => match[1] ?? match[2]).filter(Boolean);
  discover(hrefs(first.body), first.finalUrl);
  discover(sitemapUrls.slice(0, 500), origin);

  while (queue.length && pages.length < limit && Date.now() < deadline) {
    const batch = queue.splice(0, Math.min(limit > 25 ? 6 : 4, limit - pages.length));
    const results = await Promise.all(batch.map((url) => fetchWithRetry(url).then((result) => ({ url, result })).catch(() => ({ url, result: null }))));
    for (const { url, result } of results) {
      if (!result) { unreachable.push(url); continue; }
      if (result.response.status >= 400) { if (![401, 403, 429].includes(result.response.status)) broken.push({ url, status: result.response.status }); continue; }
      const key = comparableUrl(result.finalUrl);
      if (!result.response.ok || !isHtml(result.response) || !sameSite(result.finalUrl, domain) || (key !== comparableUrl(url) && seen.has(key))) continue;
      seen.add(key); seen.add(comparableUrl(url));
      pages.push(toPage(result));
      discover(hrefs(result.body), result.finalUrl);
    }
  }

  return {
    domain, url: first.finalUrl, checkedAt: new Date().toISOString(),
    requested: limit, discovered: found.size, blockedByRobots: blocked, broken, unreachable,
    stoppedEarly: pages.length < limit && queue.length > 0,
    ...gradeWebsite(pages, { robotsTxt, sitemap, llmsTxt, aiBlocked }),
  };
}
export type SiteGrade = Awaited<ReturnType<typeof gradeSite>>;
