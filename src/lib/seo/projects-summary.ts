import type { Db } from "mongodb";
import { compare, iso, type Day } from "./search-history.ts";

/** One row of the all-websites table. Search numbers are null until Search Console history has been read. */
export type ProjectRow = {
  domain: string; name: string; verified: boolean;
  health: number | null; errors: number | null; warnings: number | null; pages: number | null; auditedAt: string | null;
  search: { clicks: number; impressions: number; position: number; clicksChange: number | null; impressionsChange: number | null; positionChange: number | null; to: string } | null;
};
type Site = { domain: string; name?: string; organizationId?: unknown; verifiedAt?: unknown; lastAudit?: { score?: number; issueCounts?: { critical?: number; warning?: number }; pageCount?: number; completedAt?: unknown } | null };

const PERIOD = 28;
const pct = (now: number, before: number) => before ? Math.round((now - before) / before * 1000) / 10 : null;

/** Last 28 days against the 28 before, ending on the newest saved day for each site. */
export function searchRow(days: Day[]): ProjectRow["search"] {
  if (!days.length) return null;
  const to = days.reduce((latest, day) => day.date > latest ? day.date : latest, days[0].date);
  const from = iso(Date.parse(to) - (PERIOD - 1) * 86_400_000);
  const { current, previous, hasPrevious } = compare(days, from, to);
  return {
    clicks: current.clicks, impressions: current.impressions, position: current.position, to,
    clicksChange: hasPrevious ? pct(current.clicks, previous.clicks) : null,
    impressionsChange: hasPrevious ? pct(current.impressions, previous.impressions) : null,
    positionChange: hasPrevious && previous.position ? Math.round((current.position - previous.position) * 10) / 10 : null,
  };
}

export async function projectsSummary(db: Db, websites: Site[]): Promise<ProjectRow[]> {
  const since = iso(Date.now() - 70 * 86_400_000);
  const history = websites.length ? await db.collection("seo_search_history").find(
    { websiteDomain: { $in: websites.map((site) => site.domain) }, organizationId: { $in: [...new Set(websites.map((site) => site.organizationId))] }, date: { $gte: since } },
    { projection: { _id: 0, organizationId: 1, websiteDomain: 1, date: 1, clicks: 1, impressions: 1, position: 1 } },
  ).toArray() : [];
  return websites.map((site) => {
    const days = history.filter((row) => row.websiteDomain === site.domain && String(row.organizationId) === String(site.organizationId)) as unknown as Day[];
    const audit = site.lastAudit;
    const completed = audit?.completedAt ? new Date(audit.completedAt as string) : null;
    return {
      domain: site.domain, name: site.name || site.domain, verified: Boolean(site.verifiedAt),
      health: typeof audit?.score === "number" ? audit.score : null,
      errors: audit?.issueCounts?.critical ?? null, warnings: audit?.issueCounts?.warning ?? null, pages: audit?.pageCount ?? null,
      auditedAt: completed && Number.isFinite(completed.getTime()) ? completed.toISOString() : null,
      search: searchRow(days),
    };
  });
}
