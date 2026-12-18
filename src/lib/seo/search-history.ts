import type { Db, Document } from "mongodb";
import { googleApiError } from "@/lib/integrations/google";
import { searchConsoleLookup } from "@/lib/integrations/free-research";
import { percentChange, previousReportRange } from "@/lib/integrations/google-reports";
import { compareText } from "../compare.ts";

/**
 * Search Console history kept by us. Google keeps only 16 months, so every synced day is saved here
 * and the history keeps growing from the day the site was first connected. All numbers are Google's own.
 */
export type Day = { date: string; clicks: number; impressions: number; position: number };
export type Bucket = Day & { ctr: number };
export type Aggregate = "daily" | "weekly" | "monthly";
export type Breakdown = { key: string; clicks: number; impressions: number; position: number; ctr: number };

const DAY = 86_400_000;
/** Search Console keeps about 16 months; the API accepts dates back to here. */
export const GOOGLE_HISTORY_DAYS = 486;
/** Recent days are re-read because Google keeps adding late data for about three days. */
export const RESYNC_DAYS = 4;
export const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

/** The days to ask Google for: everything it has on the first sync, then from a few days before the last saved day. */
export function syncRange(lastSaved: string | null, today = Date.now()) {
  const endDate = iso(today - 2 * DAY);
  const earliest = iso(today - GOOGLE_HISTORY_DAYS * DAY);
  const startDate = lastSaved ? [iso(Date.parse(lastSaved) - RESYNC_DAYS * DAY), earliest].sort().at(-1)! : earliest;
  return startDate > endDate ? null : { startDate, endDate };
}

const weekStart = (date: string) => {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
};

/** Adds days into weeks (Monday start) or months. Position is weighted by impressions, as Google does. */
export function aggregate(days: Day[], by: Aggregate): Bucket[] {
  const groups = new Map<string, Day[]>();
  for (const day of [...days].sort((a, b) => compareText(a.date, b.date))) {
    const key = by === "daily" ? day.date : by === "weekly" ? weekStart(day.date) : `${day.date.slice(0, 7)}-01`;
    groups.set(key, [...(groups.get(key) ?? []), day]);
  }
  return [...groups].map(([date, rows]) => ({ date, ...totalsOf(rows) }));
}

type Metrics = { clicks: number; impressions: number; position: number };
/** Sums clicks and impressions; position is weighted by impressions and CTR is a percentage. */
function totalsOf(rows: Metrics[]) {
  const clicks = rows.reduce((sum, row) => sum + row.clicks, 0);
  const impressions = rows.reduce((sum, row) => sum + row.impressions, 0);
  const position = impressions ? Math.round(rows.reduce((sum, row) => sum + row.position * row.impressions, 0) / impressions * 10) / 10 : 0;
  return { clicks, impressions, position, ctr: impressions ? Math.round(clicks / impressions * 10_000) / 100 : 0 };
}
const breakdown = (key: string, rows: Metrics[]): Breakdown => ({ key, ...totalsOf(rows) });

/** Totals for one period and the period of the same length before it. */
export function compare(days: Day[], from: string, to: string) {
  const length = Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;
  const before = { from: iso(Date.parse(from) - length * DAY), to: iso(Date.parse(from) - DAY) };
  const inRange = (a: string, b: string) => days.filter((day) => day.date >= a && day.date <= b);
  const current = totalsOf(inRange(from, to));
  const previous = totalsOf(inRange(before.from, before.to));
  return { current, previous, previousRange: before, hasPrevious: inRange(before.from, before.to).length > 0 };
}

/** Page rows grouped by their first folder ("/blog/post" → "/blog/"). The home page is "/". */
export function folders(pages: Breakdown[]): Breakdown[] {
  const groups = new Map<string, Breakdown[]>();
  for (const page of pages) {
    let folder = "/";
    try { const first = new URL(page.key).pathname.split("/").filter(Boolean); folder = first.length > 1 ? `/${first[0]}/` : "/"; } catch { /* keep "/" */ }
    groups.set(folder, [...(groups.get(folder) ?? []), page]);
  }
  return [...groups].map(([key, rows]) => breakdown(key, rows)).sort((a, b) => b.clicks - a.clicks);
}

type Row = { keys?: string[]; clicks?: number; impressions?: number; position?: number };
const toBreakdown = (rows: Row[]): Breakdown[] => rows.flatMap((row) => row.keys?.[0]
  ? [breakdown(row.keys[0], [{ clicks: Number(row.clicks) || 0, impressions: Number(row.impressions) || 0, position: Number(row.position) || 0 }])]
  : []);

/** Reads new days from Google and saves them; also saves the latest 28-day country, page and folder breakdowns. */
export async function syncSearchHistory(db: Db, website: Document, domain: string) {
  const lookup = await searchConsoleLookup(db, website.organizationId, domain);
  if (lookup.status !== "ok") return { ok: false as const, status: lookup.status, message: lookup.message };
  const { accessToken, property } = lookup.context;
  const scope = { organizationId: website.organizationId, websiteDomain: domain };
  const history = db.collection("seo_search_history");
  const last = await history.findOne(scope, { sort: { date: -1 }, projection: { date: 1 } });
  const query = async (body: Record<string, unknown>) => {
    const response = await fetch(`https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`, {
      method: "POST", redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(25_000),
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(await googleApiError(response, "Search Console data could not be read."));
    return ((await response.json().catch(() => ({}))) as { rows?: Row[] }).rows ?? [];
  };
  const range = syncRange(typeof last?.date === "string" ? last.date : null);
  let added = 0;
  if (range) {
    const rows = await query({ ...range, dimensions: ["date"], rowLimit: 1000 });
    const now = new Date();
    const writes = rows.flatMap((row) => row.keys?.[0] ? [{ updateOne: {
      filter: { ...scope, date: row.keys[0] },
      update: { $set: { ...scope, date: row.keys[0], clicks: Number(row.clicks) || 0, impressions: Number(row.impressions) || 0, position: Number(row.position) || 0, property, syncedAt: now } },
      upsert: true,
    } }] : []);
    if (writes.length) added = (await history.bulkWrite(writes, { ordered: false })).upsertedCount;
  }
  const recent = { startDate: iso(Date.now() - 30 * DAY), endDate: iso(Date.now() - 3 * DAY) };
  const [countries, pages, queries] = await Promise.all([
    query({ ...recent, dimensions: ["country"], rowLimit: 250 }),
    query({ ...recent, dimensions: ["page"], rowLimit: 5000 }),
    query({ ...recent, dimensions: ["query"], rowLimit: 5000 }),
  ]);
  const pageRows = toBreakdown(pages);
  const generatedAt = new Date();
  await db.collection("seo_search_breakdowns").updateOne(scope, { $set: { ...scope, property, range: recent, countries: toBreakdown(countries), pages: pageRows, folders: folders(pageRows), queries: toBreakdown(queries), generatedAt } }, { upsert: true });
  await saveOverviewReports(db, scope, property, query, generatedAt);
  await db.collection("websites").updateOne({ _id: website._id }, { $set: { searchHistorySyncedAt: generatedAt } });
  return { ok: true as const, added, range, generatedAt };
}

/**
 * Saves the two reports the SEO overview reads (last 28 days by query with the 28 before, and 90 days by date),
 * in the same shape the Search Console screen saves, so the overview stays current without a visit.
 */
async function saveOverviewReports(db: Db, scope: { organizationId: unknown; websiteDomain: string }, property: string, query: (body: Record<string, unknown>) => Promise<Row[]>, generatedAt: Date) {
  const endDate = iso(Date.now() - 3 * DAY);
  const startDate = iso(Date.parse(endDate) - 27 * DAY);
  const previous = previousReportRange(startDate, endDate);
  const dailyStart = iso(Date.parse(endDate) - 89 * DAY);
  const [rows, previousRows, daily] = await Promise.all([
    query({ startDate, endDate, dimensions: ["query"], rowLimit: 250, dataState: "final" }),
    query({ ...previous, dimensions: ["query"], rowLimit: 250, dataState: "final" }),
    query({ startDate: dailyStart, endDate, dimensions: ["date"], rowLimit: 400, dataState: "final" }),
  ]);
  const prior = new Map(previousRows.map((row) => [row.keys?.join("\u0000") || "", row]));
  const comparisonRows = rows.map((row) => {
    const before = prior.get(row.keys?.join("\u0000") || "");
    const pair = (key: "clicks" | "impressions") => ({ current: row[key] || 0, previous: before?.[key] || 0, changePercent: percentChange(row[key] || 0, before?.[key] || 0) });
    return { keys: row.keys || [], clicks: pair("clicks"), impressions: pair("impressions"), position: { current: row.position || 0, previous: before?.position || 0, change: before ? Math.round(((row.position || 0) - (before.position || 0)) * 100) / 100 : null } };
  });
  const base = { ...scope, createdBy: "system", property, country: "", generatedAt, source: "Google Search Console API" };
  await db.collection("google_search_console_reports").insertMany([
    { ...base, dimension: "query", startDate, endDate, previousDateRange: previous, rowCount: rows.length, rows, comparisonRows, queryOpportunities: [] },
    { ...base, dimension: "date", startDate: dailyStart, endDate, previousDateRange: null, rowCount: daily.length, rows: daily, comparisonRows: [] },
  ]);
}
