import type { Db, Document } from "mongodb";
import { calculateAuthorityIndex } from "./authority-index";
import { backlinkTotals, type BacklinkRow } from "./domain-report";

/**
 * Works out the Authority Index from what is saved for a website. Backlinks come from the provider summary
 * when there is one, otherwise from the newest uploaded backlink file.
 */
export async function loadAuthority(db: Db, website: Document, domain: string) {
  const since = new Date(Date.now() - 90 * 86400_000);
  const scope = { organizationId: website.organizationId, websiteDomain: domain };
  const [provider, imported, searchQueries, audit] = await Promise.all([
    db.collection("seo_research_reports").findOne({ ...scope, kind: "backlinks", fetchedAt: { $gte: since } }, { sort: { fetchedAt: -1 }, projection: { result: 1, fetchedAt: 1 } }),
    db.collection("seo_research_reports").findOne({ ...scope, kind: "import_backlinks", targetDomain: domain, fetchedAt: { $gte: since } }, { sort: { fetchedAt: -1 }, projection: { result: 1, fetchedAt: 1 } }),
    db.collection("google_search_console_reports").findOne({ ...scope, dimension: "query", country: { $in: ["", null] }, generatedAt: { $gte: since } }, { sort: { generatedAt: -1 }, projection: { rows: 1, generatedAt: 1 } }),
    db.collection("seo_audits").findOne({ ...scope, status: "completed", completedAt: { $gte: since } }, { sort: { completedAt: -1 }, projection: { auditId: 1, completedAt: 1 } }),
  ]);
  const pages = audit ? await db.collection("seo_pages").find({ ...scope, auditId: audit.auditId })
    .limit(100).project({ _id: 0, status: 1, finalUrl: 1, url: 1, robots: 1 }).toArray() : [];
  const summary = Array.isArray(provider?.result) && provider.result[0] && typeof provider.result[0] === "object" ? provider.result[0] as Record<string, unknown> : null;
  const rows = Array.isArray(imported?.result) ? imported.result as BacklinkRow[] : [];
  const fromFile = !summary && rows.length ? { referring_domains: backlinkTotals(rows).referringDomains } : null;
  const result = calculateAuthorityIndex({
    backlinks: summary ?? fromFile,
    searchQueries: Array.isArray(searchQueries?.rows) ? searchQueries.rows.slice(0, 250) : null,
    pages,
    primaryKeywords: Array.isArray(website.primaryKeywords) ? website.primaryKeywords.filter((item: unknown): item is string => typeof item === "string") : [],
  });
  const sourceDates = { backlinks: (summary ? provider : imported)?.fetchedAt, searchQueries: searchQueries?.generatedAt, crawl: audit?.completedAt };
  return { result, sourceDates };
}
