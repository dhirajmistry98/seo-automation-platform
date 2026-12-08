import { createHash } from "node:crypto";
import type { AuditedPage } from "../audit.ts";
import { issue, plural } from "./issue.ts";

export type RedirectHop = { url: string; status: number };
export type SiteFiles = { robotsFound: boolean; sitemapFound: boolean; sitemapUrls: string[] };

const key = (value: string) => {
  try {
    const url = new URL(value);
    url.hash = "";
    if (url.pathname !== "/") url.pathname = url.pathname.replace(/\/+$/, "");
    return url.href;
  } catch { return null; }
};

const resolve = (href: string, base: string) => { try { return key(new URL(href, base).href); } catch { return null; } };

const indexable = (page: AuditedPage) => page.status < 300 && !/\bnoindex\b/i.test(page.robots);

/** Fingerprint of the visible text, so pages with the same words are found even when the markup differs. */
export function contentFingerprint(html: string) {
  const body = html.match(/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i)?.[1] ?? html;
  const text = body.replace(/<script\b[\s\S]*?<\/script\s*>|<style\b[\s\S]*?<\/style\s*>|<[^>]+>/gi, " ").replace(/\s+/g, " ").trim().toLowerCase();
  return { hash: createHash("sha1").update(text).digest("hex"), words: text ? text.split(" ").length : 0 };
}

/** Checks that compare pages with each other, with the sitemap and with robots.txt. Adds findings to the pages. */
export function addSiteChecks(pages: AuditedPage[], files: SiteFiles) {
  const byKey = new Map(pages.flatMap((page) => { const k = key(page.url); return k ? [[k, page] as const] : []; }));

  // Same visible text on several pages. Pages that point their canonical elsewhere are already handled.
  const groups = new Map<string, AuditedPage[]>();
  for (const page of pages) {
    if (!page.content || page.content.words < 50 || !indexable(page)) continue;
    if (page.canonical && resolve(page.canonical, page.finalUrl) !== key(page.finalUrl)) continue;
    groups.set(page.content.hash, [...(groups.get(page.content.hash) ?? []), page]);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    for (const page of group) page.issues.push(issue("content.duplicate", "Duplicate content", "warning", `The visible text of this page is identical to ${plural(group.length - 1, "other page")}.`, "Merge the pages, write unique text, or point a canonical link to the main version.", group.filter((item) => item !== page).map((item) => item.url).slice(0, 5).join(", ")));
  }

  for (const page of pages) {
    // Redirects on the way to this page
    const hops = page.redirectChain ?? [];
    if (hops.length >= 2) page.issues.push(issue("technical.redirect_chain", "Redirect chain", "warning", `Reaching this page takes ${hops.length} redirects. Each one slows visitors and wastes crawl time.`, "Point the first URL, and links to it, straight at the final page.", [...hops.map((hop) => `${hop.url} (${hop.status})`), page.finalUrl].join(" → ").slice(0, 600)));
    const temporary = hops.filter((hop) => hop.status === 302 || hop.status === 307);
    if (temporary.length) page.issues.push(issue("technical.redirect_temporary", "Temporary redirect", "notice", "A 302 or 307 redirect tells search engines the move is temporary, so they may keep the old URL.", "Use a 301 or 308 redirect if the move is permanent.", temporary.map((hop) => `${hop.url} (${hop.status})`).join(", ").slice(0, 400)));

    // Canonical pointing at a page that is broken or redirects
    if (page.canonical && page.status < 300) {
      const target = byKey.get(resolve(page.canonical, page.finalUrl) ?? "");
      if (target && target !== page && target.status >= 400) page.issues.push(issue("technical.canonical_broken", "Canonical points to a broken page", "critical", "The page names a main version that returns an error, so search engines may drop both.", "Point the canonical to a working page, usually this page itself.", `${target.url} returned HTTP ${target.status}`));
      else if (target && target !== page && (target.redirectChain?.length ?? 0) > 0) page.issues.push(issue("technical.canonical_redirect", "Canonical points to a redirect", "warning", "The page names a main version that redirects somewhere else.", "Point the canonical straight at the final URL.", `${target.url} redirects to ${target.finalUrl}`));
    }
  }

  // HSTS is a server setting, so it is reported once per host instead of on every page.
  const hstsHosts = new Set<string>();
  for (const page of pages) {
    const host = resolve(page.finalUrl, page.finalUrl) ? new URL(page.finalUrl).host : "";
    if (hstsHosts.has(host)) page.issues = page.issues.filter((item) => item.ruleId !== "technical.hsts_missing");
    else if (page.issues.some((item) => item.ruleId === "technical.hsts_missing")) hstsHosts.add(host);
  }

  // robots.txt and sitemap, reported once on the first page
  const root = pages[0];
  if (root) {
    if (!files.robotsFound) root.issues.push(issue("technical.robots_missing", "No robots.txt file", "notice", "The site has no robots.txt. Crawlers then assume everything is allowed and cannot find your sitemap from it.", "Add /robots.txt with a Sitemap: line.", "robots.txt did not return a file"));
    if (!files.sitemapFound) root.issues.push(issue("technical.sitemap_not_found", "No XML sitemap found", "warning", "No sitemap was found at /sitemap.xml or in robots.txt, so search engines must find every page through links.", "Create an XML sitemap, list it in robots.txt and submit it in Search Console.", "No sitemap found"));
  }
  if (!files.sitemapFound) return;
  const inSitemap = new Set(files.sitemapUrls.flatMap((url) => { const k = key(url); return k ? [k] : []; }));
  for (const page of pages) {
    const k = key(page.url);
    if (!k) continue;
    const listed = inSitemap.has(k);
    if (listed && page.status >= 400) page.issues.push(issue("technical.sitemap_bad_url", "Sitemap lists a broken page", "warning", "Your sitemap asks search engines to crawl a page that returns an error.", "Remove the URL from the sitemap or fix the page.", `HTTP ${page.status}`));
    else if (listed && (page.redirectChain?.length ?? 0) > 0) page.issues.push(issue("technical.sitemap_bad_url", "Sitemap lists a redirect", "warning", "Sitemaps should list final URLs only.", "Replace the URL in the sitemap with the address it redirects to.", `redirects to ${page.finalUrl}`));
    else if (listed && /\bnoindex\b/i.test(page.robots)) page.issues.push(issue("technical.sitemap_bad_url", "Sitemap lists a noindex page", "warning", "The sitemap asks search engines to index a page that tells them not to.", "Remove the page from the sitemap, or remove the noindex.", page.robots));
    else if (!listed && indexable(page) && page.status === 200 && !page.redirectChain?.length) page.issues.push(issue("technical.sitemap_page_missing", "Page is not in the sitemap", "notice", "This indexable page was found through links but is not listed in your sitemap.", "Add the page to the XML sitemap so search engines find it sooner.", page.url));
  }
}
