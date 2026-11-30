import type { Db } from "mongodb";
import type { ImportRow } from "./research-import";

export type TrendSnapshot = { id: string; provider: string; country: string; device: string; observedDate: string; rows: ImportRow[] };
export async function loadOverviewTrends(db: Db, organizationId: unknown, domain: string) {
  const scope = { organizationId, websiteDomain: domain };
  const [imports, google] = await Promise.all([
    db.collection("seo_research_reports").find({ ...scope, kind: "import_overview", targetDomain: domain }).sort({ observedDate: -1, fetchedAt: -1 }).limit(20).toArray(),
    db.collection("google_search_console_reports").find({ ...scope, dimension: "date" }).sort({ generatedAt: -1 }).limit(30).toArray(),
  ]);
  return {
    imports: imports.map((r) => ({ id: String(r._id), provider: String(r.provider), country: String(r.countryCode), device: String(r.device), observedDate: String(r.observedDate), rows: r.result as ImportRow[] })),
    google: google.map((r) => ({ id: String(r._id), provider: "Google Search Console", country: String(r.country || "WORLD").toUpperCase(), device: "all", observedDate: `${r.startDate} – ${r.endDate}`, rows: ((r.rows || []) as Array<{ keys: string[]; clicks: number; impressions: number; ctr: number; position: number }>).filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.keys?.[0])).map((row) => ({ date: row.keys[0], clicks: row.clicks, impressions: row.impressions, ctr: typeof row.ctr === "number" ? row.ctr * 100 : null, position: row.position })) })),
  } satisfies { imports: TrendSnapshot[]; google: TrendSnapshot[] };
}
