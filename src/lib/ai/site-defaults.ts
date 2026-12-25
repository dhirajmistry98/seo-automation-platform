import { sortByTraffic } from "@/lib/seo/top-queries";
import type { Db } from "mongodb";

type Site = { domain?: unknown; organizationId?: unknown; primaryKeywords?: unknown; [key: string]: unknown };

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

function scopeOf(site: Site) {
  return { organizationId: site.organizationId, websiteDomain: String(site.domain || "").toLowerCase() };
}

/** Keywords and pages already saved for the website, offered as one-click choices in AI Studio. */
export async function siteDefaults(db: Db, site: Site) {
  const scope = scopeOf(site);
  const [report, pages, audit] = await Promise.all([
    db.collection("google_search_console_reports").findOne({ ...scope, dimension: "query" }, { sort: { generatedAt: -1 }, projection: { rows: 1 } }),
    db.collection("seo_pages").find({ ...scope, status: { $lt: 400 } }, { projection: { _id: 0, url: 1, title: 1, description: 1, headings: 1, wordCount: 1 } }).sort({ crawledAt: -1 }).limit(60).toArray(),
    db.collection("seo_audits").findOne({ ...scope, status: "completed" }, { sort: { completedAt: -1 }, projection: { _id: 0, score: 1 } }),
  ]);
  const queries = Array.isArray(report?.rows) ? report.rows.flatMap((row) => (Array.isArray(row.keys) && typeof row.keys[0] === "string" ? [{ keyword: row.keys[0].slice(0, 120), impressions: Number(row.impressions) || 0 }] : [])) : [];
  queries.sort((a, b) => b.impressions - a.impressions);
  const saved = Array.isArray(site.primaryKeywords) ? site.primaryKeywords.filter((item): item is string => typeof item === "string") : [];
  const keywords = [...new Set([...saved, ...queries.map((item) => item.keyword)].map((item) => item.trim()).filter(Boolean))].slice(0, 12);
  return {
    keywords,
    pages: pages.slice(0, 40).map((page) => ({ url: text(page.url, 500), title: text(page.title, 200), description: text(page.description, 400) })).filter((page) => page.url),
    hasAudit: Boolean(audit),
    hasSearchConsole: queries.length > 0,
  };
}

/** The saved audit and Search Console figures the two summary tasks write about. Null when there is nothing real to summarise. */
export async function summaryData(db: Db, site: Site) {
  const scope = scopeOf(site);
  const [audit, issues, report] = await Promise.all([
    db.collection("seo_audits").findOne({ ...scope, status: "completed" }, { sort: { completedAt: -1 }, projection: { _id: 0, score: 1, pageCount: 1, issueCounts: 1, completedAt: 1 } }),
    db.collection("seo_issues").find({ ...scope, status: "open" }, { projection: { _id: 0, title: 1, severity: 1, pageUrl: 1 } }).limit(400).toArray(),
    db.collection("google_search_console_reports").findOne({ ...scope, dimension: "query" }, { sort: { generatedAt: -1 }, projection: { rows: 1, startDate: 1, endDate: 1 } }),
  ]);
  if (!audit && !report) return null;
  const grouped = new Map<string, { title: string; severity: string; pages: number }>();
  for (const issue of issues) {
    const key = text(issue.title, 140);
    const entry = grouped.get(key) ?? { title: key, severity: text(issue.severity, 20), pages: 0 };
    entry.pages += 1;
    grouped.set(key, entry);
  }
  const rank = (severity: string) => ["critical", "high", "medium", "low"].indexOf(severity.toLowerCase());
  const openIssues = [...grouped.values()].sort((a, b) => (rank(a.severity) + 1 || 9) - (rank(b.severity) + 1 || 9) || b.pages - a.pages).slice(0, 15);
  const rows = Array.isArray(report?.rows) ? report.rows : [];
  const totals = rows.reduce((sum, row) => ({ clicks: sum.clicks + (Number(row.clicks) || 0), impressions: sum.impressions + (Number(row.impressions) || 0) }), { clicks: 0, impressions: 0 });
  const topQueries = sortByTraffic(rows as { clicks?: unknown; impressions?: unknown; keys?: unknown; position?: unknown }[]).slice(0, 10).map((row) => ({ keyword: Array.isArray(row.keys) ? row.keys[0] : "", clicks: Number(row.clicks) || 0, impressions: Number(row.impressions) || 0, position: Math.round((Number(row.position) || 0) * 10) / 10 }));
  return {
    audit: audit ? { score: audit.score ?? null, pagesCrawled: audit.pageCount ?? null, issueCounts: audit.issueCounts ?? null, completedAt: audit.completedAt ?? null, openIssueTotal: issues.length, topOpenIssues: openIssues } : null,
    searchConsole: report ? { period: { start: report.startDate, end: report.endDate }, clicks: totals.clicks, impressions: totals.impressions, topQueries } : null,
  };
}
