import { positionSummary } from "@/lib/seo/position-summary";
import { completedAudits } from "@/lib/seo/audit-history";
import type { Db } from "mongodb";
import { dailyRowsFor, buildOverview, type OverviewInput } from "@/lib/seo/site-overview";
import { loadKeywordStrategy } from "@/lib/seo/keyword-strategy-data";
import { backlinkAudit, type AuditLinkRow } from "@/lib/seo/domain-report";
import { observedMentions, type MentionSummary } from "@/lib/ai/visibility/metrics";

type Site = { organizationId?: unknown; domain?: unknown; name?: unknown; [key: string]: unknown };
type Rows = Array<{ keys?: string[]; clicks?: number; impressions?: number; position?: number }>;

/** Gathers everything stored for one site and builds its overview. Each source is optional. */
export async function loadSiteOverview(db: Db, site: Site) {
  const domain = String(site.domain ?? "").toLowerCase();
  const scope = { organizationId: site.organizationId, websiteDomain: domain } as never;
  const safe = <T,>(promise: Promise<T>, fallback: T) => promise.catch(() => fallback);
  const [crawls, scores, reports, dateReports, ga4, speeds, visibility, answers, aiRuns, issues, strategy, authorities, linkReports, positionReports] = await Promise.all([
    safe(completedAudits(db, scope as object, 20), []),
    safe(db.collection("seo_scores").find(scope).sort({ scoredAt: -1 }).limit(20).toArray(), []),
    safe(db.collection("google_search_console_reports").find({ ...(scope as object), dimension: "query", country: { $in: ["", null] } } as never).sort({ generatedAt: -1 }).limit(12).toArray(), []),
    safe(db.collection("google_search_console_reports").find({ ...(scope as object), dimension: "date", country: { $in: ["", null] } } as never).sort({ generatedAt: -1 }).limit(1).toArray(), []),
    safe(db.collection("google_analytics_reports").find(scope).sort({ generatedAt: -1 }).limit(1).toArray(), []),
    safe(db.collection("pagespeed_results").find(scope).sort({ retrievedAt: -1 }).limit(30).project({ strategy: 1, categories: 1, retrievedAt: 1, labMetrics: 1 }).toArray(), []),
    safe(db.collection("seo_visibility_reports").find(scope).sort({ calculatedAt: -1 }).limit(1).project({ scores: 1 }).toArray(), []),
    safe(db.collection("ai_answer_reports").find(scope).sort({ createdAt: -1 }).limit(1).project({ summary: 1, createdAt: 1 }).toArray(), []),
    safe(db.collection("ai_visibility_runs").find(scope).sort({ createdAt: -1 }).limit(1).project({ summary: 1, createdAt: 1 }).toArray(), []),
    safe(db.collection("seo_issues").find({ ...(scope as object), status: "open" } as never).project({ title: 1, severity: 1, ruleId: 1, pageUrl: 1, auditId: 1 }).limit(5000).toArray(), []),
    safe(loadKeywordStrategy(db, site), null),
    safe(db.collection("seo_authority_scores").find(scope).sort({ calculatedAt: -1 }).limit(1).project({ score: 1, calculatedAt: 1 }).toArray(), []),
    safe(db.collection("seo_research_reports").find({ ...(scope as object), kind: "import_backlinks", targetDomain: domain } as never).sort({ fetchedAt: -1 }).limit(1).project({ provider: 1, observedDate: 1, fetchedAt: 1, result: 1 }).toArray(), []),
    safe(db.collection("seo_search_insights_reports").find({ ...(scope as object), filterKey: /:all:all$/ } as never).sort({ generatedAt: -1 }).limit(1).project({ report: 1, generatedAt: 1 }).toArray(), []),
  ]);


  const latest = reports[0] as { rows?: Rows; startDate?: string; endDate?: string; generatedAt?: Date } | undefined;
  const date = dateReports[0] as { rows?: Rows; startDate?: string; endDate?: string; generatedAt?: Date } | undefined;
  const dateRows = dailyRowsFor(date, latest);
  const dateImpressions = dateRows.reduce((sum, row) => sum + (Number(row.impressions) || 0), 0);
  const search: OverviewInput["search"] = latest?.rows?.length || dateRows.length ? {
    queries: (latest?.rows ?? []).flatMap((row) => row.keys?.[0] ? [{ query: String(row.keys[0]), clicks: Number(row.clicks) || 0, impressions: Number(row.impressions) || 0, position: Number(row.position) || 0 }] : []),
    history: dateRows.flatMap((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.keys?.[0] || "") ? [{ date: row.keys![0], clicks: Number(row.clicks) || 0, impressions: Number(row.impressions) || 0 }] : []),
    totalClicks: dateRows.length ? dateRows.reduce((sum, row) => sum + (Number(row.clicks) || 0), 0) : null,
    totalImpressions: dateRows.length ? dateImpressions : null,
    totalPosition: dateImpressions ? dateRows.reduce((sum, row) => sum + (Number(row.position) || 0) * (Number(row.impressions) || 0), 0) / dateImpressions : null,
    totalsSource: dateRows.length ? "date" : "query_rows",
    startDate: latest?.startDate ?? date?.startDate ?? null, endDate: latest?.endDate ?? date?.endDate ?? null,
    fetchedAt: [latest?.generatedAt, ...(dateRows.length ? [date?.generatedAt] : [])].filter((value): value is Date => Boolean(value)).sort((a, b) => +a - +b)[0] ?? null,
  } : null;

  const speedBy = (strategyName: string) => {
    const row = speeds.find((item) => item.strategy === strategyName) as { categories?: { performance?: number | null } } | undefined;
    return typeof row?.categories?.performance === "number" ? row.categories.performance : null;
  };
  const metricsFor = (strategyName: string) => {
    const row = speeds.find((item) => item.strategy === strategyName) as { labMetrics?: Record<string, { displayValue?: string | null }> } | undefined;
    const pick = (id: string) => row?.labMetrics?.[id]?.displayValue ?? null;
    const entries: Array<[string, string | null]> = [["LCP", pick("largest-contentful-paint")], ["CLS", pick("cumulative-layout-shift")], ["TBT", pick("total-blocking-time")], ["FCP", pick("first-contentful-paint")], ["Speed Index", pick("speed-index")]];
    return Object.fromEntries(entries.filter((entry): entry is [string, string] => entry[1] !== null));
  };
  // The newest finished crawl, so health matches the trend even when only the crawl job recorded it.
  const audit = crawls[0] as { auditId?: string; score?: number; cleanPages?: number; scoreVersion?: string; pageCount?: number; issueCounts?: { critical: number; warning: number; notice: number }; completedAt?: Date } | undefined;
  const scoreVersion = audit?.scoreVersion ?? null;
  const readiness = (visibility[0] as { scores?: OverviewInput["readiness"] } | undefined)?.scores ?? null;
  const answerReport = answers[0] as { summary?: { answered: number; mentioned: number; cited: number; platforms?: Array<{ label: string }> }; createdAt?: Date } | undefined;
  const runReport = aiRuns[0] as { summary?: MentionSummary[]; createdAt?: Date } | undefined;
  const runIsNewer = Array.isArray(runReport?.summary) && (!answerReport?.createdAt || new Date(runReport.createdAt ?? 0).getTime() >= new Date(answerReport.createdAt).getTime());
  const summary = runIsNewer && runReport?.summary
    ? { ...observedMentions(runReport.summary), platforms: runReport.summary.filter((row) => row.answered > 0).map((row) => ({ label: row.label })), checkedAt: runReport.createdAt ?? null }
    : answerReport?.summary ? { ...answerReport.summary, checkedAt: answerReport.createdAt ?? null } : null;
  const comparison = (ga4[0] as { report?: { comparison?: OverviewInput["ga4"] } } | undefined)?.report?.comparison ?? null;

  const authority = authorities[0] as { score?: number; calculatedAt?: Date } | undefined;
  const links = linkReports[0] as { provider?: string; observedDate?: string; fetchedAt?: Date; result?: AuditLinkRow[] } | undefined;
  const input: OverviewInput = {
    authority: typeof authority?.score === "number" ? { score: authority.score, calculatedAt: authority.calculatedAt ?? null } : null,
    backlinks: links?.result ? { ...backlinkAudit(links.result, links.observedDate ?? links.fetchedAt), provider: links.provider || "Imported", updatedAt: links.observedDate ?? links.fetchedAt ?? null } : null,
    engines: runIsNewer && runReport?.summary ? runReport.summary : [],
    audit: audit && typeof audit.score === "number" && audit.issueCounts ? { score: audit.score, cleanPages: typeof audit.cleanPages === "number" ? audit.cleanPages : null, scoreVersion, pageCount: Number(audit.pageCount) || 0, issueCounts: audit.issueCounts, completedAt: audit.completedAt ?? null } : null,
    // Saved scores, plus crawls that have a score but no separate score record.
    healthHistory: [...scores.filter((row) => (row.version ?? null) === scoreVersion), ...crawls.filter((crawl) => (crawl.scoreVersion ?? null) === scoreVersion && !scores.some((row) => row.auditId === crawl.auditId)).map((crawl) => ({ score: crawl.score, scoredAt: crawl.completedAt }))]
      .flatMap((row) => typeof row.score === "number" && row.scoredAt ? [{ date: row.scoredAt as Date, score: row.score as number }] : []),
    search, ga4: comparison,
    speed: { mobile: speedBy("mobile"), desktop: speedBy("desktop"), metrics: { mobile: metricsFor("mobile"), desktop: metricsFor("desktop") }, history: speeds.flatMap((row) => typeof row.categories?.performance === "number" ? [{ date: row.retrievedAt as Date, performance: row.categories.performance as number }] : []) },
    readiness, answers: summary,
    openIssues: issues.flatMap((row) => row.auditId === audit?.auditId && row.title ? [{ title: String(row.title), severity: String(row.severity || "notice"), ruleId: row.ruleId ? String(row.ruleId) : undefined, pageUrl: row.pageUrl ? String(row.pageUrl) : undefined }] : []),
    competitors: Array.isArray(site.competitorDomains) ? (site.competitorDomains as unknown[]).filter((item): item is string => typeof item === "string") : [],
    strategy: strategy ? { quickWins: strategy.strategy.quickWins.length, contentGaps: strategy.strategy.contentGaps.length } : null,
  };
  const saved = positionReports[0] as { report?: Parameters<typeof positionSummary>[0]; generatedAt?: Date } | undefined;
  return { ...buildOverview(input), positions: positionSummary(saved?.report, saved?.generatedAt) };
}
