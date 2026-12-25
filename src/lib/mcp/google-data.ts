/**
 * Live Google reports for MCP tools: Search Console performance and URL inspection, Analytics reports,
 * and Business Profile posts. Each call uses the website's own connected Google account.
 * The caller must check that the user may read this website before calling.
 */
import { sortByTraffic } from "@/lib/seo/top-queries";
import type { Db } from "mongodb";
import { getGoogleAccessToken } from "@/lib/integrations/google";
import { defaultReportRange, isValidReportDate, previousReportRange, reportRangeIsValid } from "@/lib/integrations/google-reports";
import { analyticsProperty, google, opportunities, searchConsoleProperty, type LiveSite } from "@/lib/mcp/live";

type Period = { startDate: string; endDate: string };
type SearchRow = { keys?: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number };
type GaRow = { dimensionValues?: Array<{ value?: string }>; metricValues?: Array<{ value?: string }> };
const round = (value: number, places = 1) => Math.round(value * 10 ** places) / 10 ** places;

/** A date range from explicit dates, else the last `days` days ending `lagDays` ago. */
export function chooseRange(args: Record<string, unknown>, lagDays: number): Period {
  const latest = defaultReportRange(1, lagDays).endDate;
  if (isValidReportDate(args.startDate) && isValidReportDate(args.endDate)) {
    if (!reportRangeIsValid(args.startDate, args.endDate) || args.endDate > latest) throw new Error(`Choose a date range of up to 366 days that ends on or before ${latest}.`);
    return { startDate: args.startDate, endDate: args.endDate };
  }
  const days = Number.isInteger(args.days) ? Math.min(365, Math.max(1, Number(args.days))) : 28;
  return defaultReportRange(days, lagDays);
}

const limitOf = (value: unknown, fallback: number, max: number) => (Number.isInteger(value) ? Math.min(max, Math.max(1, Number(value))) : fallback);
const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

// ---------- Search Console ----------

const SC_DIMENSIONS = ["query", "page", "country", "device", "date", "searchAppearance"];

export async function searchConsolePerformance(db: Db, site: LiveSite, args: Record<string, unknown>) {
  const token = await getGoogleAccessToken(db, site.organizationId, site.domain, "search_console");
  const property = await searchConsoleProperty(token, site.domain);
  const range = chooseRange(args, 3), previous = previousReportRange(range.startDate, range.endDate);
  const requested = Array.isArray(args.dimensions) ? args.dimensions.filter((item): item is string => typeof item === "string" && SC_DIMENSIONS.includes(item)) : [];
  const dimensions = [...new Set(requested.length ? requested : ["query"])].slice(0, 3);
  const filters = [
    ...(text(args.queryContains, 200) ? [{ dimension: "query", operator: "contains", expression: text(args.queryContains, 200) }] : []),
    ...(text(args.pageContains, 500) ? [{ dimension: "page", operator: "contains", expression: text(args.pageContains, 500) }] : []),
    ...(/^[a-z]{3}$/i.test(text(args.country, 3)) ? [{ dimension: "country", operator: "equals", expression: text(args.country, 3).toLowerCase() }] : []),
    ...(["DESKTOP", "MOBILE", "TABLET"].includes(text(args.device, 10).toUpperCase()) ? [{ dimension: "device", operator: "equals", expression: text(args.device, 10).toUpperCase() }] : []),
  ];
  const rowLimit = limitOf(args.limit, 100, 1000);
  const sortBy = args.sortBy === "impressions" ? "impressions" : "clicks";
  const endpoint = `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`;
  const query = (period: Period, dims: string[], limit: number) => google<{ rows?: SearchRow[] }>(endpoint, token, { ...period, dataState: "final", rowLimit: limit, ...(dims.length ? { dimensions: dims } : {}), ...(filters.length ? { dimensionFilterGroups: [{ filters }] } : {}) }).then((data) => data.rows ?? []);
  const [now, before, rows] = await Promise.all([query(range, [], 1), query(previous, [], 1), query(range, dimensions, 1000)]);
  // Rank before cutting, so "top N" is right. A date series stays in date order.
  const ranked = (dimensions[0] === "date" ? rows : sortByTraffic(rows, sortBy)).slice(0, rowLimit);
  const totals = (row?: SearchRow) => (row ? { clicks: row.clicks ?? 0, impressions: row.impressions ?? 0, ctrPercent: round((row.ctr ?? 0) * 100, 2), position: round(row.position ?? 0) } : null);
  return {
    domain: site.domain, source: "Google Search Console", property, period: range, previousPeriod: previous, dimensions, filters,
    totals: totals(now[0]), previousTotals: totals(before[0]), rowCount: ranked.length, sortedBy: dimensions[0] === "date" ? "date" : sortBy,
    rows: ranked.map((row) => ({ ...Object.fromEntries(dimensions.map((name, index) => [name, row.keys?.[index] ?? ""])), clicks: row.clicks ?? 0, impressions: row.impressions ?? 0, ctrPercent: round((row.ctr ?? 0) * 100, 2), position: round(row.position ?? 0) })),
    note: "Search Console data is delayed by about three days and hides some rare queries for privacy.",
  };
}

export async function searchOpportunities(db: Db, site: LiveSite, args: Record<string, unknown>) {
  const token = await getGoogleAccessToken(db, site.organizationId, site.domain, "search_console");
  const property = await searchConsoleProperty(token, site.domain);
  const range = chooseRange(args, 3);
  const endpoint = `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`;
  const [queries, pairs] = await Promise.all([
    google<{ rows?: SearchRow[] }>(endpoint, token, { ...range, dataState: "final", rowLimit: 1000, dimensions: ["query"] }).then((data) => data.rows ?? []),
    google<{ rows?: SearchRow[] }>(endpoint, token, { ...range, dataState: "final", rowLimit: 1000, dimensions: ["query", "page"] }).then((data) => data.rows ?? []),
  ]);
  // Several pages sharing one search can split its clicks.
  const byQuery = new Map<string, Array<{ page: string; impressions: number; clicks: number; position: number }>>();
  for (const row of pairs) {
    const [queryText, page] = row.keys ?? [];
    if (!queryText || !page) continue;
    byQuery.set(queryText, [...(byQuery.get(queryText) ?? []), { page, impressions: row.impressions ?? 0, clicks: row.clicks ?? 0, position: round(row.position ?? 0) }]);
  }
  const sharedSearches = [...byQuery].flatMap(([queryText, pages]) => {
    const total = pages.reduce((sum, item) => sum + item.impressions, 0);
    const competing = pages.filter((item) => total > 0 && item.impressions / total >= 0.1);
    return competing.length >= 2 && total >= 20 ? [{ query: queryText, impressions: total, pages: competing.sort((a, b) => b.impressions - a.impressions).slice(0, 5) }] : [];
  }).sort((a, b) => b.impressions - a.impressions).slice(0, 25);
  return { domain: site.domain, source: "Google Search Console", property, period: range, queriesReviewed: queries.length, ...opportunities(queries), sharedSearches, note: "Opportunities come only from rows Google returned. Search volume is not inferred." };
}

const urlInProperty = (url: URL, property: string) => {
  if (property.startsWith("sc-domain:")) { const host = property.slice(10).toLowerCase().replace(/^www\./, ""); const own = url.hostname.toLowerCase().replace(/^www\./, ""); return own === host || own.endsWith(`.${host}`); }
  return url.href.startsWith(property);
};

export async function inspectUrls(db: Db, site: LiveSite, args: Record<string, unknown>) {
  const raw = Array.isArray(args.urls) ? args.urls.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean) : [];
  if (!raw.length || raw.length > 10) throw new Error("Pass one to ten full page addresses in urls.");
  const token = await getGoogleAccessToken(db, site.organizationId, site.domain, "search_console");
  const property = await searchConsoleProperty(token, site.domain);
  const results = [];
  // One at a time: Google allows about 600 inspections a minute per property.
  for (const value of [...new Set(raw)]) {
    let target: URL;
    try { target = new URL(value); } catch { results.push({ url: value, error: "Not a full address. Include https://." }); continue; }
    if (!["http:", "https:"].includes(target.protocol) || !urlInProperty(target, property)) { results.push({ url: value, error: "This address is not inside the website's Search Console property." }); continue; }
    try {
      const body = await google<{ inspectionResult?: { indexStatusResult?: Record<string, unknown>; mobileUsabilityResult?: Record<string, unknown>; richResultsResult?: Record<string, unknown>; inspectionResultLink?: string } }>("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", token, { inspectionUrl: target.href, siteUrl: property });
      const status = body.inspectionResult?.indexStatusResult ?? {};
      results.push({
        url: target.href, verdict: status.verdict ?? "VERDICT_UNSPECIFIED", coverageState: status.coverageState ?? null, indexingState: status.indexingState ?? null,
        lastCrawlTime: status.lastCrawlTime ?? null, pageFetchState: status.pageFetchState ?? null, robotsTxtState: status.robotsTxtState ?? null,
        googleCanonical: status.googleCanonical ?? null, userCanonical: status.userCanonical ?? null, crawledAs: status.crawledAs ?? null,
        richResults: body.inspectionResult?.richResultsResult?.verdict ?? null, searchConsoleLink: body.inspectionResult?.inspectionResultLink ?? null,
      });
    } catch (error) { results.push({ url: target.href, error: error instanceof Error ? error.message.slice(0, 300) : "Inspection failed." }); }
  }
  return { domain: site.domain, source: "Google Search Console URL Inspection API", property, inspected: results.length, results, note: "Google does not offer Request Indexing through its API. Use the searchConsoleLink to request it." };
}

// ---------- Google Analytics ----------

type GaReport = { dimensions: string[]; metrics: string[]; orderBy?: string; limit: number; filter?: Record<string, unknown> };
const ORGANIC = { filter: { fieldName: "sessionDefaultChannelGroup", stringFilter: { matchType: "EXACT", value: "Organic Search", caseSensitive: false } } };

/** Each Analytics tool is one or more named reports over the same property and period. */
export const GA_VIEWS: Record<string, { label: string; reports: Record<string, GaReport>; compare?: boolean }> = {
  overview: { label: "Overview", compare: true, reports: {
    totals: { dimensions: [], metrics: ["activeUsers", "newUsers", "sessions", "engagedSessions", "engagementRate", "averageSessionDuration", "screenPageViews", "keyEvents", "totalRevenue"], limit: 1 },
    organicTotals: { dimensions: [], metrics: ["activeUsers", "sessions", "engagedSessions", "keyEvents"], limit: 1, filter: ORGANIC },
    channels: { dimensions: ["sessionDefaultChannelGroup"], metrics: ["sessions", "activeUsers", "keyEvents"], orderBy: "sessions", limit: 20 },
  } },
  traffic: { label: "Traffic", reports: {
    daily: { dimensions: ["date"], metrics: ["activeUsers", "sessions", "engagedSessions", "screenPageViews", "keyEvents"], limit: 400 },
    channels: { dimensions: ["sessionDefaultChannelGroup"], metrics: ["sessions", "activeUsers", "engagementRate", "keyEvents"], orderBy: "sessions", limit: 20 },
  } },
  pages: { label: "Pages", reports: { pages: { dimensions: ["pagePath", "pageTitle"], metrics: ["screenPageViews", "activeUsers", "userEngagementDuration", "keyEvents"], orderBy: "screenPageViews", limit: 100 } } },
  sources: { label: "Sources", reports: { sources: { dimensions: ["sessionSource", "sessionMedium"], metrics: ["sessions", "activeUsers", "engagedSessions", "keyEvents"], orderBy: "sessions", limit: 100 } } },
  events: { label: "Events", reports: { events: { dimensions: ["eventName"], metrics: ["eventCount", "totalUsers", "eventCountPerUser"], orderBy: "eventCount", limit: 100 } } },
  conversions: { label: "Key events (conversions)", reports: {
    byEvent: { dimensions: ["eventName"], metrics: ["keyEvents", "totalRevenue"], orderBy: "keyEvents", limit: 50 },
    byChannel: { dimensions: ["sessionDefaultChannelGroup"], metrics: ["keyEvents", "sessions", "sessionKeyEventRate"], orderBy: "keyEvents", limit: 20 },
  } },
  demographics: { label: "Demographics", reports: {
    countries: { dimensions: ["country"], metrics: ["activeUsers", "sessions"], orderBy: "activeUsers", limit: 30 },
    cities: { dimensions: ["city"], metrics: ["activeUsers", "sessions"], orderBy: "activeUsers", limit: 30 },
    languages: { dimensions: ["language"], metrics: ["activeUsers"], orderBy: "activeUsers", limit: 20 },
    ageBrackets: { dimensions: ["userAgeBracket"], metrics: ["activeUsers"], orderBy: "activeUsers", limit: 10 },
    genders: { dimensions: ["userGender"], metrics: ["activeUsers"], orderBy: "activeUsers", limit: 5 },
  } },
  devices: { label: "Devices", reports: {
    categories: { dimensions: ["deviceCategory"], metrics: ["activeUsers", "sessions", "engagementRate", "keyEvents"], orderBy: "sessions", limit: 5 },
    operatingSystems: { dimensions: ["operatingSystem"], metrics: ["activeUsers", "sessions"], orderBy: "sessions", limit: 15 },
    browsers: { dimensions: ["browser"], metrics: ["activeUsers", "sessions"], orderBy: "sessions", limit: 15 },
  } },
  landing_pages: { label: "Landing pages", reports: { landingPages: { dimensions: ["landingPagePlusQueryString"], metrics: ["sessions", "activeUsers", "engagedSessions", "engagementRate", "keyEvents", "bounceRate"], orderBy: "sessions", limit: 100 } } },
};

function gaRows(rows: GaRow[] | undefined, report: GaReport) {
  return (rows ?? []).map((row) => ({
    ...Object.fromEntries(report.dimensions.map((name, index) => [name, row.dimensionValues?.[index]?.value ?? ""])),
    ...Object.fromEntries(report.metrics.map((name, index) => [name, round(Number(row.metricValues?.[index]?.value) || 0, 3)])),
  }));
}

export async function analyticsReport(db: Db, site: LiveSite, view: string, args: Record<string, unknown>) {
  const spec = GA_VIEWS[view];
  if (!spec) throw new Error("Unknown Analytics report.");
  const token = await getGoogleAccessToken(db, site.organizationId, site.domain, "analytics");
  const property = await analyticsProperty(db, site, token, /^\d{4,30}$/.test(text(args.analyticsPropertyId, 30)) ? text(args.analyticsPropertyId, 30) : "");
  const range = chooseRange(args, 1), previous = previousReportRange(range.startDate, range.endDate);
  const organicOnly = args.organicOnly === true;
  const endpoint = `https://analyticsdata.googleapis.com/v1beta/properties/${property.propertyId}:runReport`;
  const run = (report: GaReport, period: Period) => google<{ rows?: GaRow[] }>(endpoint, token, {
    dateRanges: [period], metrics: report.metrics.map((name) => ({ name })), limit: String(limitOf(args.limit, report.limit, report.limit)),
    ...(report.dimensions.length ? { dimensions: report.dimensions.map((name) => ({ name })) } : {}),
    ...(report.orderBy ? { orderBys: [{ metric: { metricName: report.orderBy }, desc: true }] } : report.dimensions[0] === "date" ? { orderBys: [{ dimension: { dimensionName: "date" } }] } : {}),
    ...(report.filter ? { dimensionFilter: report.filter } : organicOnly ? { dimensionFilter: ORGANIC } : {}),
  }).then((data) => gaRows(data.rows, report));
  const entries = Object.entries(spec.reports);
  // Each report answers on its own, so one unsupported dimension (for example age without Google signals) does not hide the rest.
  const settled = await Promise.all(entries.map(([, report]) => run(report, range).then((rows) => ({ rows }), (error: unknown) => ({ error: error instanceof Error ? error.message.slice(0, 300) : "failed" }))));
  const reports = Object.fromEntries(entries.map(([name], index) => [name, settled[index]]));
  const comparison = spec.compare ? await run(spec.reports.totals, previous).then((rows) => rows[0] ?? null, () => null) : undefined;
  return {
    domain: site.domain, source: "Google Analytics Data API", view: spec.label, propertyId: property.propertyId, propertyName: property.name,
    period: range, ...(spec.compare ? { previousPeriod: previous, previousTotals: comparison } : {}), organicOnly, reports,
    note: "Figures come straight from the connected Google Analytics property. Thresholds can hide small demographic groups.",
  };
}

export async function analyticsRealtime(db: Db, site: LiveSite, args: Record<string, unknown>) {
  const token = await getGoogleAccessToken(db, site.organizationId, site.domain, "analytics");
  const property = await analyticsProperty(db, site, token, /^\d{4,30}$/.test(text(args.analyticsPropertyId, 30)) ? text(args.analyticsPropertyId, 30) : "");
  const endpoint = `https://analyticsdata.googleapis.com/v1beta/properties/${property.propertyId}:runRealtimeReport`;
  const reports: Record<string, GaReport> = {
    totals: { dimensions: [], metrics: ["activeUsers", "screenPageViews", "eventCount"], limit: 1 },
    pages: { dimensions: ["unifiedScreenName"], metrics: ["activeUsers", "screenPageViews"], orderBy: "activeUsers", limit: 20 },
    countries: { dimensions: ["country"], metrics: ["activeUsers"], orderBy: "activeUsers", limit: 20 },
    devices: { dimensions: ["deviceCategory"], metrics: ["activeUsers"], orderBy: "activeUsers", limit: 5 },
  };
  const entries = Object.entries(reports);
  const settled = await Promise.all(entries.map(([, report]) => google<{ rows?: GaRow[] }>(endpoint, token, {
    metrics: report.metrics.map((name) => ({ name })), limit: String(report.limit),
    ...(report.dimensions.length ? { dimensions: report.dimensions.map((name) => ({ name })) } : {}),
    ...(report.orderBy ? { orderBys: [{ metric: { metricName: report.orderBy }, desc: true }] } : {}),
  }).then((data) => ({ rows: gaRows(data.rows, report) }), (error: unknown) => ({ error: error instanceof Error ? error.message.slice(0, 300) : "failed" }))));
  return { domain: site.domain, source: "Google Analytics Realtime API", propertyId: property.propertyId, propertyName: property.name, window: "last 30 minutes", fetchedAt: new Date().toISOString(), reports: Object.fromEntries(entries.map(([name], index) => [name, settled[index]])) };
}

// ---------- Business Profile ----------

/** The location to read: the one passed, else the one used last for reviews. */
export async function businessLocation(db: Db, site: LiveSite, requested: unknown) {
  if (typeof requested === "string" && requested) {
    if (!/^accounts\/\d{1,30}\/locations\/\d{1,30}$/.test(requested)) throw new Error("locationName must look like accounts/123/locations/456.");
    return requested;
  }
  const saved = await db.collection("google_business_profile_review_reports").findOne({ organizationId: site.organizationId, websiteDomain: site.domain }, { sort: { generatedAt: -1 }, projection: { locationName: 1 } });
  if (typeof saved?.locationName === "string" && /^accounts\/\d+\/locations\/\d+$/.test(saved.locationName)) return saved.locationName;
  throw new Error("Choose the Business Profile location first: open Local SEO > Business Profile in the dashboard and load its reviews, or pass locationName as accounts/123/locations/456.");
}

export async function businessUpdates(db: Db, site: LiveSite, args: Record<string, unknown>) {
  const locationName = await businessLocation(db, site, args.locationName);
  const token = await getGoogleAccessToken(db, site.organizationId, site.domain, "business_profile");
  const url = new URL(`https://mybusiness.googleapis.com/v4/${locationName}/localPosts`);
  url.searchParams.set("pageSize", String(limitOf(args.limit, 20, 100)));
  const data = await google<{ localPosts?: Array<Record<string, unknown>> }>(url.href, token);
  const posts = (data.localPosts ?? []).map((post) => ({
    name: post.name, topicType: post.topicType ?? null, state: post.state ?? null, summary: typeof post.summary === "string" ? post.summary.slice(0, 1500) : null,
    callToAction: post.callToAction ?? null, event: post.event ?? null, offer: post.offer ?? null, createTime: post.createTime ?? null, updateTime: post.updateTime ?? null, searchUrl: post.searchUrl ?? null,
  }));
  return { domain: site.domain, source: "Google Business Profile API (local posts)", locationName, count: posts.length, posts, fetchedAt: new Date().toISOString() };
}
