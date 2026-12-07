import { CRUX_METRICS } from "./crux.ts";

/**
 * Core Web Vitals for each page, from real Chrome visitors over the last 28 days (CrUX).
 * Pages with too few visitors have no record; those show as "no data", never an estimate.
 */
export type Rating = "good" | "needs improvement" | "poor";
export type PageVitals = { url: string; level: "page" | "none"; vitals: Record<string, { p75: number; rating: Rating }>; passes: boolean | null };
type CruxRecord = { record?: { metrics?: Record<string, { percentiles?: { p75?: number | string } }> } };

export const rate = (id: string, p75: number): Rating => {
  const metric = CRUX_METRICS.find((item) => item.id === id)!;
  return p75 <= metric.good ? "good" : p75 <= metric.poor ? "needs improvement" : "poor";
};

/** A page passes only when every vital it has data for is good, as in Search Console's report. */
export function parsePageRecord(url: string, data: CruxRecord | null): PageVitals {
  const vitals: PageVitals["vitals"] = {};
  for (const { id } of CRUX_METRICS) {
    const raw = data?.record?.metrics?.[id]?.percentiles?.p75;
    const p75 = typeof raw === "string" ? Number(raw) : raw;
    if (typeof p75 === "number" && Number.isFinite(p75)) vitals[id] = { p75, rating: rate(id, p75) };
  }
  const values = Object.values(vitals);
  return { url, level: values.length ? "page" : "none", vitals, passes: values.length ? values.every((item) => item.rating === "good") : null };
}

export async function fetchPageVitals(urls: string[], key: string, formFactor: "PHONE" | "DESKTOP" = "PHONE") {
  const query = async (url: string) => {
    const response = await fetch("https://chromeuxreport.googleapis.com/v1/records:queryRecord", {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(10_000),
      headers: { "content-type": "application/json", "x-goog-api-key": key }, body: JSON.stringify({ url, formFactor }),
    });
    if (response.status === 404) return parsePageRecord(url, null);
    if (response.status === 403) throw new Error("Google refused the request. Enable the “Chrome UX Report API” for your Google API key.");
    if (!response.ok) throw new Error(`The Chrome UX Report returned an error (${response.status}).`);
    return parsePageRecord(url, await response.json().catch(() => null) as CruxRecord | null);
  };
  const pages: PageVitals[] = [];
  for (let start = 0; start < urls.length; start += 5) pages.push(...await Promise.all(urls.slice(start, start + 5).map(query)));
  return pages;
}

/** Counts for the summary bar: pages passing, failing, and without enough visitors. */
export const vitalsSummary = (pages: PageVitals[]) => ({
  passing: pages.filter((page) => page.passes === true).length,
  failing: pages.filter((page) => page.passes === false).length,
  noData: pages.filter((page) => page.passes === null).length,
});
