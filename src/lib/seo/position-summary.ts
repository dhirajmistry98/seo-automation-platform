/** The overview's Position tracking card, from the saved Search Console position report. */
type Tracked = { keyword?: unknown; position?: unknown; previous?: unknown; impressions?: unknown };
type Report = {
  period?: { startDate?: string; endDate?: string };
  filters?: { country?: string; device?: string };
  totals?: { visibility?: number | null };
  previousTotals?: { visibility?: number | null };
  trend?: Array<{ visibility?: number | null }>;
  tracked?: Tracked[];
};

const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
const inTopTen = (value: number | null) => value !== null && value <= 10;

export function positionSummary(report: Report | null | undefined, generatedAt?: Date | null) {
  if (!report?.totals) return null;
  const rows = (report.tracked ?? []).flatMap((row) => typeof row.keyword === "string"
    ? [{ keyword: row.keyword, position: num(row.position), previous: num(row.previous), impressions: num(row.impressions) ?? 0 }] : []);
  const visibility = num(report.totals.visibility);
  const before = num(report.previousTotals?.visibility);
  return {
    visibility,
    change: visibility !== null && before !== null ? Math.round((visibility - before) * 10) / 10 : null,
    trend: (report.trend ?? []).map((day) => num(day.visibility) ?? 0),
    topTen: rows.filter((row) => inTopTen(row.position)).length,
    entered: rows.filter((row) => inTopTen(row.position) && !inTopTen(row.previous)).length,
    lost: rows.filter((row) => !inTopTen(row.position) && inTopTen(row.previous)).length,
    tracked: rows.length,
    keywords: [...rows].sort((a, b) => b.impressions - a.impressions || (a.position ?? 999) - (b.position ?? 999)).slice(0, 5),
    startDate: report.period?.startDate ?? null,
    endDate: report.period?.endDate ?? null,
    country: report.filters?.country ?? "",
    device: report.filters?.device ?? "",
    generatedAt: generatedAt ?? null,
  };
}
