import { getWorkspaceData } from "@/lib/workspace-data";
import { comparableMentionChange, observedMentions, type MentionRun } from "@/lib/ai/visibility/metrics";
import { compareText } from "../compare.ts";

export type SearchMetricRow = { keys?: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number };
export type SearchComparisonRow = { clicks?: { current?: number; previous?: number }; impressions?: { current?: number; previous?: number } };
export type StoredSearchReport = { websiteDomain: string; organizationId?: unknown; property: string; generatedAt: Date | string; dimension: string; startDate: string; endDate: string; rows?: SearchMetricRow[]; comparisonRows?: SearchComparisonRow[] };
export type StoredAiReport = { websiteDomain: string; organizationId?: unknown; kind: string; fetchedAt: Date | string; platform?: string; locationName?: string; countryName?: string; result?: unknown[] };
export type StoredReadinessReport = { websiteDomain: string; organizationId?: unknown; calculatedAt: Date | string; scores?: { geo?: number; aeo?: number; llmo?: number } };

export type StoredAnswerReport = { websiteDomain: string; brand: string; createdAt: Date; summary: { answered: number; mentioned: number; cited: number; platforms: Array<{ label: string }> } };
export type StoredAiRun = MentionRun & { createdAt: Date | string };

export function metric(value: number) { return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value); }
export function reportTime(value: Date | string) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "Time unavailable" : new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC", timeZoneName: "short" }).format(date);
}
export function reportDateTime(value: Date | string) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}
export function scoreValue(value: number | undefined) { return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : null; }

/** Loads everything the Overview page shows, tolerating an unavailable database. */
export async function loadOverview(userId: string) {
  let websites: Awaited<ReturnType<typeof getWorkspaceData>>["websites"] = [];
  let openTaskCount = 0;
  let connectedCount = 0;
  let latestSearchReport: StoredSearchReport | null = null;
  let dateReport: StoredSearchReport | null = null;
  let queryReport: StoredSearchReport | null = null;
  let latestAiReport: StoredAiReport | null = null;
  let latestAnswers: StoredAnswerReport | null = null;
  let latestAiRun: StoredAiRun | null = null;
  let aiMentionChange: number | null = null;
  let latestReadinessReport: StoredReadinessReport | null = null;
  let ready = false;
  try {
    const workspace = await getWorkspaceData(userId);
    ({ websites } = workspace);
    ready = workspace.available;
    if (workspace.db) {
      openTaskCount = await workspace.db.collection("seo_tasks").countDocuments({ organizationId: { $in: workspace.organizationIds }, status: { $ne: "done" } });
      connectedCount = await workspace.db.collection("google_connections").countDocuments({ organizationId: { $in: workspace.organizationIds }, status: "connected" });
      const overviewScope = { organizationId: { $in: workspace.organizationIds }, websiteDomain: { $in: websites.map((site) => site.domain) } };
      const [searchReports, aiReports, readinessReports, answerReports, aiRuns] = await Promise.all([
        workspace.db.collection<StoredSearchReport>("google_search_console_reports").find({ ...overviewScope, country: { $in: ["", null] } }).sort({ generatedAt: -1 }).limit(50).toArray(),
        workspace.db.collection<StoredAiReport>("seo_research_reports").find({ ...overviewScope, kind: "ai_visibility" }).sort({ fetchedAt: -1 }).limit(20).toArray(),
        workspace.db.collection<StoredReadinessReport>("seo_visibility_reports").find(overviewScope).sort({ calculatedAt: -1 }).limit(20).toArray(),
        workspace.db.collection("ai_answer_reports").find(overviewScope, { projection: { websiteDomain: 1, brand: 1, createdAt: 1, summary: 1 } }).sort({ createdAt: -1 }).limit(1).toArray(),
        workspace.db.collection<StoredAiRun>("ai_visibility_runs").find(overviewScope).sort({ createdAt: -1 }).limit(20).project<StoredAiRun>({ websiteDomain: 1, brand: 1, createdAt: 1, summary: 1, "results.engine": 1, "results.question": 1, "results.answered": 1 }).toArray(),
      ]);
      latestAnswers = (answerReports[0] as unknown as StoredAnswerReport | undefined) ?? null;
      const newestRun = aiRuns[0] ?? null;
      latestAiRun = newestRun && (!latestAnswers || new Date(newestRun.createdAt).getTime() >= new Date(latestAnswers.createdAt).getTime()) ? newestRun : null;
      if (latestAiRun) {
        const priorComparable = aiRuns.slice(1).find((run) => comparableMentionChange(latestAiRun!, run) !== null);
        aiMentionChange = priorComparable ? comparableMentionChange(latestAiRun, priorComparable) : null;
      }
      // Date rows give property totals, including queries omitted from a bounded query table.
      dateReport = searchReports.find((report) => report.dimension === "date" && Boolean(report.rows?.length)) ?? null;
      queryReport = searchReports.find((report) => report.dimension === "query" && report.websiteDomain === dateReport?.websiteDomain)
        ?? searchReports.find((report) => report.dimension === "query") ?? null;
      latestSearchReport = dateReport ?? queryReport ?? searchReports[0] ?? null;
      const aiDomain = latestAiRun?.websiteDomain ?? latestAnswers?.websiteDomain ?? aiReports[0]?.websiteDomain ?? websites[0]?.domain ?? null;
      latestAiReport = aiReports.find((report) => report.websiteDomain === aiDomain) ?? null;
      latestReadinessReport = readinessReports.find((report) => report.websiteDomain === aiDomain) ?? null;
    }
  } catch (error) { ready = false; console.error("Dashboard overview could not load:", error); }
  const latestAudit = websites.flatMap((site) => site.lastAudit?.score !== undefined ? [{ ...site.lastAudit, websiteDomain: site.domain }] : [])
    .sort((a, b) => new Date(b.completedAt ?? 0).getTime() - new Date(a.completedAt ?? 0).getTime())[0] ?? null;
  const searchRows = latestSearchReport?.rows || [];
  const organicClicks = searchRows.reduce((sum, row) => sum + (Number.isFinite(row.clicks) ? Number(row.clicks) : 0), 0);
  const organicImpressions = searchRows.reduce((sum, row) => sum + (Number.isFinite(row.impressions) ? Number(row.impressions) : 0), 0);
  const organicPositionWeight = searchRows.reduce((sum, row) => sum + (Number.isFinite(row.position) && Number.isFinite(row.impressions) ? Number(row.position) * Number(row.impressions) : 0), 0);
  const organicPositionImpressions = searchRows.reduce((sum, row) => sum + (Number.isFinite(row.position) && Number.isFinite(row.impressions) ? Number(row.impressions) : 0), 0);
  const organicCtr = organicImpressions ? (organicClicks / organicImpressions) * 100 : 0;
  const priorClicks = (latestSearchReport?.comparisonRows || []).reduce((sum, row) => sum + (Number.isFinite(row.clicks?.previous) ? Number(row.clicks?.previous) : 0), 0);
  const clicksChange = priorClicks > 0 ? ((organicClicks - priorClicks) / priorClicks) * 100 : null;
  const aiResultCount = latestAiReport?.result?.length ?? 0;
  const trendRows = dateReport ? (dateReport.rows || []).filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.keys?.[0] || "")).sort((a, b) => compareText((a.keys?.[0] || ""), b.keys?.[0] || "")).slice(-21) : [];
  const observed = latestAiRun ? observedMentions(latestAiRun.summary) : latestAnswers?.summary ?? null;
  const aiPercent = observed?.answered ? Math.round((observed.mentioned / observed.answered) * 100) : null;
  return { websites, ready, openTaskCount, connectedCount, latestSearchReport, dateReport, queryReport, latestAiReport, latestAnswers, latestAiRun, aiMentionChange, latestReadinessReport, latestAudit, organicClicks, organicImpressions, organicPositionWeight, organicPositionImpressions, organicCtr, clicksChange, aiResultCount, trendRows, aiPercent };
}

export type OverviewData = Awaited<ReturnType<typeof loadOverview>>;
