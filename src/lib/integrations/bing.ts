import { compareText } from "../compare.ts";
/**
 * Bing Webmaster Tools through Microsoft's JSON service, using the owner's own API key.
 * The key travels in the address, so request addresses are never logged or returned.
 */
export const BING_BASE = "https://ssl.bing.com/webmaster/api.svc/json/";

export class BingError extends Error {
  status: number;
  constructor(message: string, status = 502) { super(message); this.status = status; }
}

export const isBingKey = (value: string) => /^[A-Za-z0-9]{16,128}$/.test(value);
const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");
export function sameHost(url: string, domain: string) {
  try { const parsed = new URL(url); return /^https?:$/.test(parsed.protocol) && bare(parsed.hostname) === bare(domain); } catch { return false; }
}

export async function bingCall(method: string, apiKey: string, options: { query?: Record<string, string>; body?: Record<string, string> } = {}): Promise<unknown> {
  const url = new URL(BING_BASE + method);
  url.search = new URLSearchParams({ ...options.query, apikey: apiKey }).toString();
  let response: Response;
  try {
    response = await fetch(url, { method: options.body ? "POST" : "GET", headers: options.body ? { "Content-Type": "application/json; charset=utf-8" } : undefined, body: options.body ? JSON.stringify(options.body) : undefined, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  } catch { throw new BingError("Bing did not respond. Please try again shortly."); }
  const payload = await response.json().catch(() => null) as { d?: unknown; ErrorCode?: number } | null;
  if (payload?.ErrorCode === 3) throw new BingError("Bing rejected the API key. Create or copy it again in Bing Webmaster Tools.", 400);
  if (!response.ok || !payload || !("d" in payload)) throw new BingError("Bing could not complete the request. Check the website in Bing Webmaster Tools.");
  return payload.d;
}

const rows = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object") : []);
const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0);

/** The verified Bing site that matches this domain, if the key's owner has one. */
export function findBingSite(sites: unknown, domain: string) {
  const matches = rows(sites).filter((site) => site.IsVerified === true && typeof site.Url === "string" && sameHost(site.Url, domain)).map((site) => String(site.Url));
  return matches.find((url) => url.startsWith("https://")) ?? matches[0] ?? null;
}

/** Bing sends dates as "/Date(1316156400000-0700)/". */
export function bingDate(value: unknown) {
  const ms = typeof value === "string" ? /\/Date\((-?\d+)/.exec(value)?.[1] : undefined;
  const date = ms ? new Date(Number(ms)) : null;
  return date && !Number.isNaN(date.getTime()) && date.getUTCFullYear() > 2000 ? date.toISOString().slice(0, 10) : null;
}

export type BingRow = { name: string; clicks: number; impressions: number; position: number | null };
/** Adds up the weekly rows per search or page. Position is weighted by impressions. */
export function summarize(value: unknown, limit = 100): BingRow[] {
  const found = new Map<string, { clicks: number; impressions: number; weighted: number; weight: number }>();
  for (const row of rows(value)) {
    const name = typeof row.Query === "string" ? row.Query : "";
    if (!name) continue;
    const total = found.get(name) ?? { clicks: 0, impressions: 0, weighted: 0, weight: 0 };
    const impressions = count(row.Impressions), position = count(row.AvgImpressionPosition);
    total.clicks += count(row.Clicks); total.impressions += impressions;
    if (position) { total.weighted += position * impressions; total.weight += impressions; }
    found.set(name, total);
  }
  return [...found].map(([name, t]) => ({ name, clicks: t.clicks, impressions: t.impressions, position: t.weight ? Math.round((t.weighted / t.weight) * 10) / 10 : null }))
    .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions).slice(0, limit);
}

export const traffic = (value: unknown) => rows(value).flatMap((row) => { const date = bingDate(row.Date); return date ? [{ date, clicks: count(row.Clicks), impressions: count(row.Impressions) }] : []; }).sort((a, b) => compareText(a.date, b.date));
export const feeds = (value: unknown) => rows(value).slice(0, 50).map((row) => ({ url: String(row.Url ?? ""), status: String(row.Status ?? "—"), urls: count(row.UrlCount), crawled: bingDate(row.LastCrawled) }));
