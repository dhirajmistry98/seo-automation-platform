import type { Db } from "mongodb";
import { buildAuditOverview, type Counts, type PageLite } from "@/lib/seo/audit-overview";
import { completedAudits } from "@/lib/seo/audit-history";
import { rankPages } from "@/lib/seo/audit-pages";
import { compareText } from "../compare.ts";

type Site = { organizationId: unknown; domain: string; rankTrackingCountryCode?: string; rankTrackingCountryName?: string };
type AuditDoc = { auditId: string; score?: number; cleanPages?: number; affectedPages?: number; scoreVersion?: string; issueCounts?: Counts; pageCount?: number; completedAt?: Date; skippedByRobots?: number };

const validCounts = (value: unknown): value is Counts => !!value && typeof value === "object" && ["critical", "warning", "notice"].every((key) => Number.isFinite((value as Record<string, unknown>)[key]));

/** Latest completed crawl, the one before it, and the stored pages, shaped for the audit overview. Null until a crawl has finished. */
export async function loadAuditOverview(db: Db, site: Site, auditId?: string) {
  const scope = { organizationId: site.organizationId, websiteDomain: site.domain } as never;
  const audits = await completedAudits(db, scope as object) as AuditDoc[];
  // "latest" is the crawl being viewed: the newest unless an earlier date was picked.
  const index = Math.max(0, audits.findIndex((item) => item.auditId === auditId));
  const latest = audits[index];
  const before = audits[index + 1];
  if (!latest || typeof latest.score !== "number" || !validCounts(latest.issueCounts)) return null;
  const [pages, speeds, visibilityReports, backlinkReports, savedBacklinks] = await Promise.all([
    db.collection("seo_pages").find({ ...(scope as object), auditId: latest.auditId } as never).limit(500).project({ _id: 0, url: 1, finalUrl: 1, status: 1, hreflang: 1, issues: 1 }).toArray(),
    db.collection("pagespeed_results").find(scope).sort({ retrievedAt: -1 }).limit(10).project({ strategy: 1, categories: 1, retrievedAt: 1 }).toArray(),
    db.collection("seo_visibility_reports").find(scope).sort({ calculatedAt: -1 }).limit(1).project({ scores: 1, dimensions: 1, calculatedAt: 1 }).toArray(),
    db.collection("seo_research_reports").find({ ...(scope as object), kind: "import_backlinks", targetDomain: site.domain } as never).sort({ fetchedAt: -1 }).limit(1).project({ provider: 1, observedDate: 1, fetchedAt: 1, rowCount: 1, result: 1 }).toArray(),
    db.collection("seo_backlinks").countDocuments(scope),
  ]);
  const lite: PageLite[] = pages.map((page) => ({
    url: String(page.url), finalUrl: typeof page.finalUrl === "string" ? page.finalUrl : undefined, status: Number(page.status) || 0, hreflangCount: Array.isArray(page.hreflang) ? page.hreflang.length : 0,
    issues: Array.isArray(page.issues) ? page.issues.flatMap((item: Record<string, unknown>) => typeof item.ruleId === "string" ? [{ ruleId: item.ruleId, title: String(item.title || item.ruleId), severity: (["critical", "warning", "notice"].includes(String(item.severity)) ? item.severity : "notice") as PageLite["issues"][number]["severity"], ...(typeof item.recommendation === "string" && item.recommendation.trim() ? { recommendation: item.recommendation.trim() } : {}), ...(typeof item.description === "string" ? { description: item.description } : {}), ...(typeof item.evidence === "string" ? { evidence: item.evidence.slice(0, 600) } : {}), ...(typeof item.count === "number" ? { count: item.count } : {}) }] : []) : [],
  }));
  const previous = before && validCounts(before.issueCounts) ? before.issueCounts : null;
  const overview = buildAuditOverview({ pages: lite, skippedByRobots: latest.skippedByRobots, previous, counts: latest.issueCounts });
  const speed = (strategy: string) => {
    const row = speeds.find((item) => item.strategy === strategy) as { categories?: { performance?: number | null } } | undefined;
    return typeof row?.categories?.performance === "number" ? row.categories.performance : null;
  };
  const speedCategory = (strategy: string, category: "accessibility") => {
    const row = speeds.find((item) => item.strategy === strategy) as { categories?: Record<string, number | null> } | undefined;
    const value = row?.categories?.[category];
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  };
  const themeScore = (key: string) => {
    const value = overview.themes.find((theme) => theme.key === key)?.percent;
    return typeof value === "number" ? value : null;
  };
  const visibility = visibilityReports[0] as { scores?: { geo?: number }; dimensions?: { geo?: { signals?: Array<{ id?: unknown; label?: unknown; status?: unknown; evidence?: unknown; recommendation?: unknown }> } }; calculatedAt?: Date } | undefined;
  const importedBacklinks = backlinkReports[0] as { provider?: string; observedDate?: string; fetchedAt?: Date; rowCount?: number; result?: Array<Record<string, unknown>> } | undefined;
  const sourceDomains = new Set<string>();
  const taggedDomains = new Set<string>();
  const domainsByCountry = new Map<string, { country: string; domains: Set<string> }>();
  for (const row of Array.isArray(importedBacklinks?.result) ? importedBacklinks.result : []) {
    if (typeof row.sourceUrl !== "string") continue;
    let host = "";
    try { host = new URL(row.sourceUrl).hostname.replace(/^www\./i, "").toLowerCase(); } catch { continue; }
    if (!host) continue;
    sourceDomains.add(host);
    const country = typeof row.sourceCountry === "string" ? row.sourceCountry.trim().slice(0, 80) : "";
    if (!country) continue;
    taggedDomains.add(host);
    const key = country.toLowerCase();
    const entry = domainsByCountry.get(key) ?? { country, domains: new Set<string>() };
    entry.domains.add(host);
    domainsByCountry.set(key, entry);
  }
  const geographies = [...domainsByCountry.values()].map(({ country, domains }) => ({ country, referringDomains: domains.size }))
    .sort((a, b) => b.referringDomains - a.referringDomains || compareText(a.country, b.country)).slice(0, 5);
  return {
    auditId: latest.auditId,
    audits: audits.map((item) => ({ auditId: item.auditId, completedAt: item.completedAt ?? null })),
    pagesToImprove: rankPages(lite.flatMap((page) => page.issues.map((item) => ({ ...item, pageUrl: page.url })))),
    score: latest.score, cleanPages: typeof latest.cleanPages === "number" ? latest.cleanPages : null, affectedPages: typeof latest.affectedPages === "number" ? latest.affectedPages : null, scoreVersion: latest.scoreVersion ?? null, counts: latest.issueCounts, completedAt: latest.completedAt ?? null, previousCompletedAt: before?.completedAt ?? null, pageCount: Number(latest.pageCount) || lite.length,
    pagesSampled: lite.length, previousScore: before?.scoreVersion === latest.scoreVersion && typeof before?.score === "number" ? before.score : null,
    history: audits.filter((audit) => audit.scoreVersion === latest.scoreVersion && typeof audit.score === "number" && audit.completedAt).reverse().map((audit) => ({ date: audit.completedAt as Date, score: audit.score as number })),
    speed: { mobile: speed("mobile"), desktop: speed("desktop") },
    radar: {
      onPage: themeScore("onPage"), geo: typeof visibility?.scores?.geo === "number" ? visibility.scores.geo : null,
      links: themeScore("internalLinking"), usability: speedCategory("mobile", "accessibility"), performance: speed("mobile"),
    },
    geoSignals: Array.isArray(visibility?.dimensions?.geo?.signals) ? visibility.dimensions.geo.signals
      .filter((signal) => signal.status !== "supported" && typeof signal.recommendation === "string")
      .slice(0, 3).map((signal) => ({ label: String(signal.label || "GEO signal"), evidence: String(signal.evidence || ""), recommendation: String(signal.recommendation) })) : [],
    geoCalculatedAt: visibility?.calculatedAt ?? null,
    backlinkGeographies: {
      top: geographies, totalDomains: sourceDomains.size, taggedDomains: taggedDomains.size,
      unknownDomains: Math.max(0, sourceDomains.size - taggedDomains.size),
      provider: importedBacklinks?.provider ?? null, observedDate: importedBacklinks?.observedDate ?? null,
      importedRows: Number(importedBacklinks?.rowCount) || 0, savedChecks: savedBacklinks,
      searchMarket: site.rankTrackingCountryName || site.rankTrackingCountryCode || null,
    },
    overview,
  };
}
