import { crawlAndAudit } from "@/lib/seo/crawler";
import { getPageHealthScore } from "@/lib/seo/audit";
import { analyzeSearchVisibility } from "@/lib/seo/search-visibility";

export function normalizeUrl(value: unknown) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().slice(0, 2048);
  if (!trimmed) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (!["http:", "https:"].includes(url.protocol) || !url.hostname.includes(".")) return null;
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

/** Collect @type values from the page's JSON-LD blocks. */
function schemaTypes(blocks: string[]) {
  const types = new Set<string>();
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    const record = node as Record<string, unknown>;
    const type = record["@type"];
    (Array.isArray(type) ? type : [type]).forEach((item) => { if (typeof item === "string") types.add(item); });
    if (record["@graph"]) visit(record["@graph"]);
  };
  for (const block of blocks) { try { visit(JSON.parse(block)); } catch { /* invalid JSON-LD is reported as an issue */ } }
  return [...types].slice(0, 12);
}

/** Live single-page SEO and AI-search readiness check, shared by the signed-in and public checkers. */
export async function runPageCheck(url: string, options: { renderHtml?: (url: string, html: string) => string } = {}): Promise<{ ok: true; result: Record<string, unknown> } | { ok: false; status: number; error: string }> {
  try {
    const started = Date.now();
    const crawl = await crawlAndAudit(url, 1, options.renderHtml ? { renderHtml: options.renderHtml } : {});
    const elapsedMs = Date.now() - started;
    const page = crawl.pages[0];
    if (!page) return { ok: false, status: 422, error: "That page could not be read. Check that it is public, returns HTML and is not blocked by robots.txt." };
    const health = getPageHealthScore(page);
    const visibility = analyzeSearchVisibility([page], crawl.searchAccess);
    const severityOrder = { critical: 0, warning: 1, notice: 2 } as const;
    const h1 = page.headings.filter((heading) => heading.level === 1).map((heading) => heading.text);
    return { ok: true, result: {
      url: page.url,
      finalUrl: page.finalUrl,
      checkedAt: new Date().toISOString(),
      elapsedMs,
      score: health.score,
      facts: {
        status: page.status,
        title: page.title || null,
        titleLength: page.title?.length ?? 0,
        description: page.description || null,
        descriptionLength: page.description?.length ?? 0,
        canonical: page.canonical || null,
        robots: page.robots || null,
        h1,
        headingCounts: { h1: h1.length, h2: page.headings.filter((heading) => heading.level === 2).length, h3: page.headings.filter((heading) => heading.level === 3).length },
        wordCount: page.wordCount,
        internalLinks: page.internalLinks.length,
        externalLinks: page.externalLinks.length,
        images: page.images.length,
        imagesMissingAlt: page.images.filter((image) => !image.decorative && (image.alt === null || !image.alt.trim())).length,
        schemaTypes: schemaTypes(page.structuredData),
        hreflang: page.hreflang.length,
        cms: page.cmsDetection?.name ?? null,
      },
      issues: [...page.issues].sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]).map(({ ruleId, title, severity, recommendation, evidence }) => ({ ruleId, title, severity, recommendation, evidence })),
      counts: { critical: page.issues.filter((item) => item.severity === "critical").length, warning: page.issues.filter((item) => item.severity === "warning").length, notice: page.issues.filter((item) => item.severity === "notice").length },
      ai: { scores: visibility.scores, recommendations: visibility.recommendations.slice(0, 6), bots: crawl.searchAccess.bots, robotsTxt: crawl.searchAccess.robotsTxt.available, llmsTxt: crawl.searchAccess.llmsTxt.status },
    } };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/private|public|blocked|not allowed|resolve/i.test(message)) return { ok: false, status: 422, error: "That address is not a public website that can be checked." };
    return { ok: false, status: 502, error: "The website could not be reached. Check the address and try again." };
  }
}
