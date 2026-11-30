import type { Db, Document } from "mongodb";
export type ReportRow = Record<string, unknown>;
export type ClientSnapshot = {
  domain: string; name: string; brand: string; preparedAt: string;
  audits: ReportRow[]; issueStats: ReportRow[]; openIssues: ReportRow[]; pageSpeed: ReportRow[];
  visibility: ReportRow | null; gsc: ReportRow | null; tasks: ReportRow[]; keywords: ReportRow[]; research?: ReportRow[];
};
/** Only these projected fields enter saved or public report snapshots. */
export async function loadClientSnapshot(db: Db, website: Document): Promise<ClientSnapshot> {
  const domain = String(website.domain);
  const scope = { organizationId: website.organizationId, websiteDomain: domain };

  const [audits, issueStats, openIssues, pageSpeed, visibility, gsc, tasks, keywords, imports] = await Promise.all([
    db.collection("seo_audits").find({ ...scope, status: "completed" }).sort({ completedAt: -1 }).limit(12).project({ _id: 0, score: 1, pageCount: 1, completedAt: 1, issueCounts: 1 }).toArray(),
    db.collection("seo_issues").aggregate([{ $match: scope }, { $group: { _id: "$status", count: { $sum: 1 } } }]).toArray(),
    db.collection("seo_issues").aggregate([{ $match: { ...scope, status: "open" } }, { $addFields: { priority: { $switch: { branches: [{ case: { $eq: ["$severity", "critical"] }, then: 0 }, { case: { $eq: ["$severity", "warning"] }, then: 1 }], default: 2 } } } }, { $sort: { priority: 1, lastDetectedAt: -1 } }, { $limit: 15 }, { $project: { _id: 0, title: 1, severity: 1, pageUrl: 1, recommendation: 1 } }]).toArray(),
    db.collection("pagespeed_results").find(scope).sort({ retrievedAt: -1 }).limit(10).project({ _id: 0, strategy: 1, categories: 1, retrievedAt: 1, url: 1 }).toArray(),
    db.collection("seo_visibility_reports").find(scope).sort({ calculatedAt: -1 }).limit(1).project({ _id: 0, scores: 1, recommendations: 1, calculatedAt: 1 }).next(),
    db.collection("google_search_console_reports").find({ ...scope, dimension: "query", country: { $in: ["", null] } }).sort({ generatedAt: -1 }).limit(1).project({ _id: 0, rows: 1, startDate: 1, endDate: 1, property: 1 }).next(),
    db.collection("seo_tasks").aggregate([{ $match: scope }, { $group: { _id: "$status", count: { $sum: 1 } } }]).toArray(),
    db.collection("keyword_targets").find({ organizationId: website.organizationId, url: { $regex: `^https?://(www\\.)?${domain.replace(/^www\./, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(/|$)` } }).sort({ updatedAt: -1 }).limit(15).project({ _id: 0, url: 1, keyword: 1, history: { $slice: -12 }, updatedAt: 1 }).toArray(),
    db.collection("seo_research_reports").find({ ...scope, source: "upload", targetDomain: domain }).sort({ observedDate: -1, fetchedAt: -1 }).limit(20).project({ kind: 1, provider: 1, observedDate: 1, countryCode: 1, device: 1, rowCount: 1, result: 1 }).toArray(),
  ]);
  const seen = new Set<string>();
  const research = imports.flatMap((r) => {
    const identity = [r.kind, r.provider, r.countryCode, r.device].join("|");
    if (seen.has(identity)) return []; seen.add(identity);
    const rows = Array.isArray(r.result) ? r.result as ReportRow[] : [];
    return [{ kind: r.kind, provider: r.provider, observedDate: r.observedDate, country: r.countryCode, device: r.device, rowCount: rows.length, ranked: rows.filter((row) => typeof row.position === "number").length, top3: rows.filter((row) => typeof row.position === "number" && row.position <= 3).length, lostLinks: rows.filter((row) => row.status === "lost").length }];
  }).slice(0, 10);

  return JSON.parse(JSON.stringify({ domain, name: typeof website.name === "string" ? website.name : domain, brand: typeof website.reportSettings?.brand === "string" && website.reportSettings.brand ? website.reportSettings.brand : "SEO STUDIO", preparedAt: new Date().toISOString(), audits, issueStats, openIssues, pageSpeed, visibility, gsc, tasks, keywords, research }));
}
