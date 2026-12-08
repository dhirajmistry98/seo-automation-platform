/** Shapes live Google Analytics and Search Console responses for the overview charts. Pure functions. */
import { addReportDays, percentChange } from "../integrations/google-reports.ts";

export type Metric = { key: string; label: string; format: "number" | "seconds" | "percent" | "ratio" | "position"; value: number | null; previous?: number | null; change: number | null; lowerIsBetter?: boolean };
export type TrendSeries = { name: string; values: Record<string, Array<number | null>> };
export type GoogleTrend = { metrics: Metric[]; dates: string[]; series: TrendSeries[]; truncated?: boolean };

type GaRow = { dimensionValues?: Array<{ value?: string }>; metricValues?: Array<{ value?: string }> };
export type GaResponse = { rows?: GaRow[]; rowCount?: number };

export const GA_SUMMARY_METRICS = ["activeUsers", "sessions", "engagedSessions", "userEngagementDuration", "engagementRate"] as const;
export const GA_TREND_METRICS = ["activeUsers", "sessions", "engagedSessions", "userEngagementDuration"] as const;

export function reportDates(startDate: string, endDate: string) {
  const dates: string[] = [];
  for (let date = startDate; date <= endDate && dates.length < 400; date = addReportDays(date, 1)) dates.push(date);
  return dates;
}

const ratio = (part: number, whole: number) => (whole > 0 ? part / whole : null);

function gaTotals(response: GaResponse) {
  const values = response.rows?.[0]?.metricValues;
  if (!values) return null;
  const [users, sessions, engaged, duration, rate] = GA_SUMMARY_METRICS.map((_, index) => Number(values[index]?.value) || 0);
  return { users, sessions, engaged, time: ratio(duration, users), perUser: ratio(engaged, users), rate: sessions > 0 ? rate * 100 : null };
}

const change = (current: number | null | undefined, previous: number | null | undefined) => (typeof current === "number" && typeof previous === "number" ? percentChange(current, previous) : null);

/** Totals come from their own report because users cannot be added up across days or channels. */
export function analyticsTrend(input: { current: GaResponse; previous: GaResponse; daily: GaResponse; startDate: string; endDate: string }): GoogleTrend {
  const now = gaTotals(input.current), before = gaTotals(input.previous);
  const cards = [["users", "Users", "number"], ["sessions", "Sessions", "number"], ["engaged", "Engaged sessions", "number"], ["time", "Avg. engagement time", "seconds"], ["perUser", "Engaged sessions per user", "ratio"], ["rate", "Engagement rate", "percent"]] as const;
  const metrics: Metric[] = cards.map(([key, label, format]) => ({ key, label, format, value: now?.[key] ?? null, change: change(now?.[key], before?.[key]) }));
  const dates = reportDates(input.startDate, input.endDate);
  const channels = new Map<string, Map<string, number[]>>();
  for (const row of input.daily.rows ?? []) {
    const day = row.dimensionValues?.[0]?.value ?? "", channel = row.dimensionValues?.[1]?.value || "(not set)";
    const date = `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`;
    const days = channels.get(channel) ?? new Map<string, number[]>();
    days.set(date, GA_TREND_METRICS.map((_, index) => Number(row.metricValues?.[index]?.value) || 0));
    channels.set(channel, days);
  }
  const series = [...channels].map(([name, days]) => {
    // Analytics leaves out days with no traffic, so counts are zero then and averages have no value.
    const at = (index: number) => dates.map((date) => days.get(date)?.[index] ?? 0);
    const [users, sessions, engaged, duration] = [at(0), at(1), at(2), at(3)];
    return {
      name, total: sessions.reduce((sum, value) => sum + value, 0),
      values: { users, sessions, engaged, time: users.map((value, i) => ratio(duration[i], value)), perUser: users.map((value, i) => ratio(engaged[i], value)), rate: sessions.map((value, i) => (value > 0 ? (engaged[i] / value) * 100 : null)) },
    };
  }).sort((a, b) => b.total - a.total).map(({ name, values }) => ({ name, values }));
  return { metrics, dates, series, truncated: (input.daily.rowCount ?? 0) > (input.daily.rows?.length ?? 0) };
}

export type SearchRow = { keys?: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number };

export function searchTrend(input: { current: SearchRow[]; previous: SearchRow[]; daily: SearchRow[]; startDate: string; endDate: string }): GoogleTrend {
  const now = input.current[0], before = input.previous[0];
  const read = (row: SearchRow | undefined, key: "clicks" | "impressions" | "ctr" | "position") => (row && row.impressions ? (key === "ctr" ? (row.ctr ?? 0) * 100 : row[key] ?? 0) : null);
  const cards = [["clicks", "Clicks", "number"], ["impressions", "Impressions", "number"], ["ctr", "Click-through rate", "percent"], ["position", "Average position", "position"]] as const;
  const metrics: Metric[] = cards.map(([key, label, format]) => ({ key, label, format, value: read(now, key), previous: read(before, key), change: change(read(now, key), read(before, key)), ...(key === "position" ? { lowerIsBetter: true } : {}) }));
  const dates = reportDates(input.startDate, input.endDate);
  const days = new Map(input.daily.map((row) => [row.keys?.[0] ?? "", row]));
  // A day Search Console did not report stays empty: it may not be processed yet.
  const values = Object.fromEntries(cards.map(([key]) => [key, dates.map((date) => read(days.get(date), key))]));
  return { metrics, dates, series: input.daily.length ? [{ name: "Google Search", values }] : [] };
}
