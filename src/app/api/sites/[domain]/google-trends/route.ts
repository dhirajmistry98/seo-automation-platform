import { getGoogleAccessToken, googlePayloadError } from "@/lib/integrations/google";
import { addReportDays, previousReportRange, reportRangeIsValid } from "@/lib/integrations/google-reports";
import { failure, guardSitePost, noStore } from "@/lib/security/site-request";
import { COUNTRIES } from "@/lib/seo/countries";
import { GA_SUMMARY_METRICS, GA_TREND_METRICS, analyticsTrend, searchTrend, type GaResponse, type SearchRow } from "@/lib/seo/google-trends";
import { sameSite } from "@/lib/seo/toolbox";

export const maxDuration = 60;
type Body = { source?: unknown; property?: unknown; startDate?: unknown; endDate?: unknown; country?: unknown };

/** An error Google reported, safe to show to the user. */
class GoogleError extends Error {}

async function google<T>(url: string, token: string, body: unknown): Promise<T> {
  const response = await fetch(url, { method: "POST", redirect: "manual", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(25_000) });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new GoogleError(googlePayloadError(payload, "Google could not return this report."));
  return payload as T;
}

/** Live totals and daily figures for one site, market and date range. Nothing is saved. */
export async function POST(request: Request, context: { params: Promise<{ domain: string }> }) {
  const guard = await guardSitePost<Body>(request, context.params, { permission: "reports.read", bucket: "google-trends", limit: 120 });
  if (guard.response) return guard.response;
  const { db, domain, website, body } = guard;
  const analytics = body.source === "analytics";
  if (!analytics && body.source !== "search") return failure("Choose Analytics or Search Console.", 400);
  const startDate = typeof body.startDate === "string" ? body.startDate : "";
  const endDate = typeof body.endDate === "string" ? body.endDate : "";
  // Today may be chosen. Visitors ahead of UTC reach their date first, so one extra day is allowed.
  const latest = addReportDays(new Date().toISOString().slice(0, 10), 1);
  if (!reportRangeIsValid(startDate, endDate) || endDate > latest) return failure(`Choose up to 366 days ending on or before ${latest}.`, 400);
  const code = typeof body.country === "string" ? body.country : "";
  const country = code ? COUNTRIES.find((item) => item.countryCode === code) : undefined;
  if (code && !country) return failure("Choose a country from the list.", 400);
  const property = typeof body.property === "string" ? body.property : "";
  if (analytics ? !/^properties\/\d{4,30}$/.test(property) : !sameSite(property.replace(/^sc-domain:/, "https://"), domain)) return failure("Choose a Google property for this website.", 400);
  const previous = previousReportRange(startDate, endDate);

  try {
    const token = await getGoogleAccessToken(db, website.organizationId, domain, analytics ? "analytics" : "search_console");
    if (analytics) {
      const url = `https://analyticsdata.googleapis.com/v1beta/${property}:runReport`;
      const filter = country ? { dimensionFilter: { filter: { fieldName: "countryId", stringFilter: { matchType: "EXACT", value: country.countryCode } } } } : {};
      const total = (range: { startDate: string; endDate: string }) => google<GaResponse>(url, token, { dateRanges: [range], metrics: GA_SUMMARY_METRICS.map((name) => ({ name })), ...filter });
      const [current, before, daily] = await Promise.all([
        total({ startDate, endDate }), total(previous),
        google<GaResponse>(url, token, { dateRanges: [{ startDate, endDate }], dimensions: [{ name: "date" }, { name: "sessionDefaultChannelGroup" }], metrics: GA_TREND_METRICS.map((name) => ({ name })), limit: "10000", ...filter }),
      ]);
      return Response.json({ ...analyticsTrend({ current, previous: before, daily, startDate, endDate }), previous }, { headers: noStore });
    }
    const url = `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`;
    const filter = country ? { dimensionFilterGroups: [{ filters: [{ dimension: "country", operator: "equals", expression: country.alpha3.toLowerCase() }] }] } : {};
    const query = (range: { startDate: string; endDate: string }, daily = false) => google<{ rows?: SearchRow[] }>(url, token, { ...range, dataState: "all", ...(daily ? { dimensions: ["date"], rowLimit: 400 } : {}), ...filter }).then((data) => data.rows ?? []);
    const [current, before, daily] = await Promise.all([query({ startDate, endDate }), query(previous), query({ startDate, endDate }, true)]);
    return Response.json({ ...searchTrend({ current, previous: before, daily, startDate, endDate }), previous }, { headers: noStore });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    if (error instanceof GoogleError) return failure(message, 502);
    console.error("google trends failed", message);
    return failure(/connect/i.test(message) ? message : "Google data is unavailable right now. Please try again.", 503);
  }
}
