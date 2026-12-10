/**
 * Live Search Console, Analytics and Bing figures for a connected AI app, fetched when it asks.
 * Each source answers on its own: "not connected" and "failed" are never reported as empty data.
 * The caller must check that the user may read this website before calling.
 */
import type { Db } from "mongodb";
import { decryptGoogleSecret, getGoogleAccessToken, googlePayloadError, type GoogleService } from "../integrations/google.ts";
import { bingCall, summarize, traffic } from "../integrations/bing.ts";
import { addReportDays, defaultReportRange, previousReportRange } from "../integrations/google-reports.ts";

export type LiveSite = { domain: string; organizationId?: unknown };
export type Source<T> = { status: "ok"; data: T } | { status: "not_connected" | "failed" | "needs_choice"; message: string; choices?: Array<{ propertyId: string; name: string }> };
export type LiveDeps = { token: (db: Db, organizationId: unknown, domain: string, service: GoogleService) => Promise<string>; decrypt: (value: string) => string };
const DEPS: LiveDeps = { token: getGoogleAccessToken, decrypt: decryptGoogleSecret };

type SearchRow = { keys?: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number };
const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");
const round = (value: number, places = 1) => Math.round(value * 10 ** places) / 10 ** places;

export async function google<T>(url: string, token: string, body?: unknown): Promise<T> {
  const response = await fetch(url, { method: body ? "POST" : "GET", redirect: "manual", headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new Error(googlePayloadError(payload, "Google could not return this report."));
  return payload as T;
}

const line = (key: string) => (row: SearchRow) => ({ [key]: row.keys?.[0] ?? "", clicks: row.clicks ?? 0, impressions: row.impressions ?? 0, ctrPercent: round((row.ctr ?? 0) * 100, 2), position: round(row.position ?? 0) });

/** The searches worth working on, taken only from the rows Google returned. */
export function opportunities(queries: SearchRow[]) {
  const rows = queries.map(line("query")) as unknown as Array<{ query: string; clicks: number; impressions: number; ctrPercent: number; position: number }>;
  const bySeen = (list: typeof rows) => [...list].sort((a, b) => b.impressions - a.impressions).slice(0, 25);
  return {
    topThree: bySeen(rows.filter((row) => row.position > 0 && row.position <= 3.4)),
    closeToTheTop: bySeen(rows.filter((row) => row.position > 3.4 && row.position <= 20 && row.impressions >= 10)),
    seenButRarelyClicked: bySeen(rows.filter((row) => row.position <= 10 && row.impressions >= 100 && row.ctrPercent < 1)),
  };
}

/** The Search Console property for a website. A domain property covers every address, so it is preferred. */
export async function searchConsoleProperty(token: string, domain: string) {
  const listed = await google<{ siteEntry?: Array<{ siteUrl: string; permissionLevel?: string }> }>("https://searchconsole.googleapis.com/webmasters/v3/sites", token);
  const matches = (listed.siteEntry ?? []).filter((entry) => {
    if (entry.permissionLevel === "siteUnverifiedUser") return false;
    try { return bare(entry.siteUrl.startsWith("sc-domain:") ? entry.siteUrl.slice(10) : new URL(entry.siteUrl).hostname) === bare(domain); } catch { return false; }
  });
  const property = (matches.find((entry) => entry.siteUrl.startsWith("sc-domain:")) ?? matches[0])?.siteUrl;
  if (!property) throw new Error(`The connected Google account has no Search Console property for ${domain}.`);
  return property;
}

async function searchConsole(db: Db, site: LiveSite, days: number, deps: LiveDeps) {
  const token = await deps.token(db, site.organizationId, site.domain, "search_console");
  const property = await searchConsoleProperty(token, site.domain);
  const range = defaultReportRange(days, 3), previous = previousReportRange(range.startDate, range.endDate);
  const query = (period: { startDate: string; endDate: string }, dimension: string | null, rowLimit: number) =>
    google<{ rows?: SearchRow[] }>(`https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`, token, { ...period, dataState: "final", rowLimit, ...(dimension ? { dimensions: [dimension] } : {}) }).then((data) => data.rows ?? []);
  const [now, before, queries, pages, countries, devices, daily] = await Promise.all([
    query(range, null, 1), query(previous, null, 1), query(range, "query", 1000), query(range, "page", 200), query(range, "country", 50), query(range, "device", 5), query(range, "date", 400),
  ]);
  const totals = (row?: SearchRow) => (row ? { clicks: row.clicks ?? 0, impressions: row.impressions ?? 0, ctrPercent: round((row.ctr ?? 0) * 100, 2), position: round(row.position ?? 0) } : null);
  return {
    property, period: range, previousPeriod: previous, totals: totals(now[0]), previousTotals: totals(before[0]),
    queriesReturned: queries.length, topQueries: queries.slice(0, 100).map(line("query")), opportunities: opportunities(queries),
    topPages: pages.slice(0, 50).map(line("page")), countries: countries.slice(0, 20).map(line("country")), devices: devices.map(line("device")), daily: daily.slice(-90).map(line("date")),
  };
}

type GaRow = { dimensionValues?: Array<{ value?: string }>; metricValues?: Array<{ value?: string }> };
export class NeedsChoice extends Error { choices: Array<{ propertyId: string; name: string }>; constructor(message: string, choices: Array<{ propertyId: string; name: string }>) { super(message); this.choices = choices; } }

/**
 * The Analytics property for a website: the one asked for, else the one used last, else the only one.
 * Only a property the account really has; with several and no earlier choice, guessing could show another website.
 */
export async function analyticsProperty(db: Db, site: LiveSite, token: string, requested: string) {
  const accounts = await google<{ accountSummaries?: Array<{ propertySummaries?: Array<{ property?: string; displayName?: string }> }> }>("https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200", token);
  const properties = (accounts.accountSummaries ?? []).flatMap((account) => account.propertySummaries ?? []).flatMap((item) => { const id = /^properties\/(\d+)$/.exec(item.property ?? "")?.[1]; return id ? [{ propertyId: id, name: item.displayName || id }] : []; });
  const saved = await db.collection("google_analytics_reports").findOne({ organizationId: site.organizationId, websiteDomain: site.domain }, { sort: { generatedAt: -1 }, projection: { propertyId: 1 } });
  const wanted = requested || String(saved?.propertyId ?? "");
  const property = properties.find((item) => item.propertyId === wanted) ?? (!requested && properties.length === 1 ? properties[0] : null);
  if (!property) {
    if (!properties.length) throw new Error("The connected Google account has no Analytics property.");
    throw new NeedsChoice("Choose the Analytics property for this website and call again with analyticsPropertyId.", properties.slice(0, 50));
  }
  return property;
}

async function analytics(db: Db, site: LiveSite, days: number, requested: string, deps: LiveDeps) {
  const token = await deps.token(db, site.organizationId, site.domain, "analytics");
  const property = await analyticsProperty(db, site, token, requested);
  const endDate = addReportDays(new Date().toISOString().slice(0, 10), -1), range = { startDate: addReportDays(endDate, -(days - 1)), endDate }, previous = previousReportRange(range.startDate, range.endDate);
  const METRICS = ["activeUsers", "sessions", "engagedSessions", "engagementRate", "screenPageViews", "conversions"];
  const report = (period: { startDate: string; endDate: string }, dimension: string | null, limit: number) =>
    google<{ rows?: GaRow[] }>(`https://analyticsdata.googleapis.com/v1beta/properties/${property.propertyId}:runReport`, token, { dateRanges: [period], metrics: METRICS.map((name) => ({ name })), limit: String(limit), ...(dimension ? { dimensions: [{ name: dimension }], orderBys: [{ metric: { metricName: "sessions" }, desc: true }] } : {}) })
      .then((data) => (data.rows ?? []).map((row) => ({ ...(dimension ? { [dimension]: row.dimensionValues?.[0]?.value ?? "" } : {}), ...Object.fromEntries(METRICS.map((name, index) => [name, round(Number(row.metricValues?.[index]?.value) || 0, 3)])) })));
  const [now, before, channels, landingPages, sources, countries, devices] = await Promise.all([
    report(range, null, 1), report(previous, null, 1), report(range, "sessionDefaultChannelGroup", 20), report(range, "landingPage", 50), report(range, "sessionSourceMedium", 30), report(range, "country", 20), report(range, "deviceCategory", 5),
  ]);
  return { propertyId: property.propertyId, propertyName: property.name, period: range, previousPeriod: previous, totals: now[0] ?? null, previousTotals: before[0] ?? null, channels, landingPages, sources, countries, devices };
}

class NotConnected extends Error {}
async function bing(db: Db, site: LiveSite, deps: LiveDeps) {
  const saved = await db.collection("seo_bing_connections").findOne({ organizationId: site.organizationId, websiteDomain: site.domain });
  if (!saved) throw new NotConnected("Bing Webmaster Tools is not connected.");
  const key = deps.decrypt(String(saved.keyEncrypted)), query = { siteUrl: String(saved.siteUrl) };
  const [queries, pages, daily] = await Promise.all([bingCall("GetQueryStats", key, { query }), bingCall("GetPageStats", key, { query }), bingCall("GetRankAndTrafficStats", key, { query })]);
  return { siteUrl: String(saved.siteUrl), topQueries: summarize(queries, 100), topPages: summarize(pages, 50), daily: traffic(daily).slice(-90) };
}

async function source<T>(label: string, run: () => Promise<T>): Promise<Source<T>> {
  try { return { status: "ok", data: await run() }; }
  catch (error) {
    if (error instanceof NeedsChoice) return { status: "needs_choice", message: error.message, choices: error.choices };
    const message = error instanceof Error ? error.message : "unknown";
    if (error instanceof NotConnected || /is not connected/i.test(message)) return { status: "not_connected", message: `${label} is not connected for this website. Connect it under Integrations.` };
    return { status: "failed", message: message.slice(0, 300) };
  }
}

export async function liveData(db: Db, site: LiveSite, options: { days?: number; analyticsPropertyId?: string } = {}, deps: LiveDeps = DEPS) {
  const days = [7, 28, 90, 365].includes(Number(options.days)) ? Number(options.days) : 28;
  const propertyId = /^\d{4,30}$/.test(options.analyticsPropertyId ?? "") ? options.analyticsPropertyId! : "";
  const [searchConsoleData, analyticsData, bingData] = await Promise.all([
    source("Search Console", () => searchConsole(db, site, days, deps)),
    source("Google Analytics", () => analytics(db, site, days, propertyId, deps)),
    source("Bing", () => bing(db, site, deps)),
  ]);
  return {
    domain: site.domain, days, fetchedAt: new Date().toISOString(), searchConsole: searchConsoleData, analytics: analyticsData, bing: bingData,
    note: "Live figures from the connected accounts. Only status \"ok\" has data. Report not_connected and failed sources to the user. No tool can guarantee a first-place ranking.",
  };
}
