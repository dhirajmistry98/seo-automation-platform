/**
 * Paid research for MCP tools: DataForSEO Labs, SERP and Backlinks APIs.
 * Every call is billed to the site operator's DataForSEO account, so callers must get the user's
 * confirmation first. Daily request caps per workspace and across the app apply on top of that.
 */
import type { Db } from "mongodb";
import { dataForSeoMode, type MetricsMode } from "@/lib/integrations/dataforseo";
import { consumeRateLimit } from "@/lib/security/rate-limit";

const DAY = 86_400_000;
const object = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {});
const first = (value: unknown) => object(Array.isArray(value) ? value[0] : null);
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
const str = (value: unknown, max = 500) => (typeof value === "string" ? value.slice(0, max) : null);

/**
 * Approximate list prices in US dollars, used only for the estimate shown before the user confirms.
 * The amount DataForSEO really charged is returned with each result as actualCostUsd.
 */
export const PRICES = {
  labsTask: 0.01, labsItem: 0.0001,
  serpLive: 0.002, mapsLive: 0.002,
  backlinksTask: 0.02, backlinksItem: 0.00003,
  placesTextSearch: 0.035,
} as const;

export type PaidEndpoint = { path: string; estimateUsd: number };

export function estimateLabs(items: number) { return round(PRICES.labsTask + PRICES.labsItem * items); }
export function estimateBacklinks(calls: number, items: number) { return round(PRICES.backlinksTask * calls + PRICES.backlinksItem * items); }
function round(value: number) { return Math.round(value * 10_000) / 10_000; }

export function paidResearchStatus() {
  const mode = dataForSeoMode();
  return { configured: Boolean(mode), mode, sampleData: mode === "sandbox" };
}

/** The country name DataForSEO expects, e.g. "IN" -> "India". */
export function locationName(countryCode: string, override?: unknown) {
  if (typeof override === "string" && /^[\p{L}\p{N} ,.'()-]{2,120}$/u.test(override.trim())) return override.trim();
  return new Intl.DisplayNames(["en"], { type: "region" }).of(countryCode) || countryCode;
}

/** Posts one task. Throws a readable error when the provider is off, capped or fails. */
export async function dataForSeo(db: Db, organizationId: unknown, path: string, task: Record<string, unknown>): Promise<{ result: Record<string, unknown>; costUsd: number; mode: MetricsMode }> {
  const mode = dataForSeoMode();
  if (!mode) throw new Error("Paid research is not configured on this server. The site operator must set DATAFORSEO_LOGIN, DATAFORSEO_PASSWORD and DATAFORSEO_MODE.");
  for (const [bucket, identity, fallback, env] of [["dataforseo-workspace", String(organizationId), 20, "DATAFORSEO_DAILY_REQUESTS_PER_WORKSPACE"], ["dataforseo-all", "all", 200, "DATAFORSEO_DAILY_REQUESTS"]] as const) {
    const configured = Number(process.env[env]);
    const max = Number.isInteger(configured) && configured > 0 ? configured : fallback;
    const limit = await consumeRateLimit(db, bucket, identity, max, DAY);
    if (!limit.allowed) throw new Error(`The daily paid research limit is reached. Try again in ${limit.retryAfterSeconds} seconds.`);
  }
  const host = mode === "live" ? "api.dataforseo.com" : "sandbox.dataforseo.com";
  const response = await fetch(`https://${host}/v3/${path}`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${process.env.DATAFORSEO_LOGIN}:${process.env.DATAFORSEO_PASSWORD}`).toString("base64")}`, "Content-Type": "application/json" },
    body: JSON.stringify([task]),
    cache: "no-store",
    signal: AbortSignal.timeout(40_000),
  });
  const payload = object(await response.json().catch(() => null));
  const taskResult = first(payload.tasks);
  if (!response.ok || payload.status_code !== 20000 || taskResult.status_code !== 20000) {
    throw new Error(`DataForSEO could not complete this request: ${String(taskResult.status_message || payload.status_message || `HTTP ${response.status}`).slice(0, 200)}`);
  }
  return { result: first(taskResult.result), costUsd: num(payload.cost) ?? 0, mode };
}

const items = (result: Record<string, unknown>) => (Array.isArray(result.items) ? result.items.map(object) : []);

function keywordRow(item: Record<string, unknown>) {
  const info = object(item.keyword_info), props = object(item.keyword_properties), intent = object(item.search_intent_info);
  return {
    keyword: str(item.keyword, 200), searchVolume: num(info.search_volume), cpc: num(info.cpc), competition: num(info.competition),
    difficulty: num(props.keyword_difficulty), intent: str(intent.main_intent, 30),
    monthlySearches: Array.isArray(info.monthly_searches) ? info.monthly_searches.slice(0, 12).map(object).map((row) => ({ year: row.year, month: row.month, volume: num(row.search_volume) })) : [],
  };
}

export const parse = {
  keywordIdeas: (result: Record<string, unknown>) => items(result).map(keywordRow),
  keywordsForSite: (result: Record<string, unknown>) => items(result).map(keywordRow),
  domainOverview: (result: Record<string, unknown>) => {
    const row = items(result)[0] ?? {}, metrics = object(row.metrics), organic = object(metrics.organic), paid = object(metrics.paid);
    const block = (value: Record<string, unknown>) => ({ keywords: num(value.count), estimatedTrafficValue: num(value.etv), estimatedPaidTrafficCost: num(value.estimated_paid_traffic_cost), top1: num(value.pos_1), top2to3: num(value.pos_2_3), top4to10: num(value.pos_4_10), top11to20: num(value.pos_11_20), newKeywords: num(value.is_new), lostKeywords: num(value.is_lost), upKeywords: num(value.is_up), downKeywords: num(value.is_down) });
    return { organic: block(organic), paid: block(paid) };
  },
  rankedKeywords: (result: Record<string, unknown>) => ({
    total: num(result.total_count),
    items: items(result).map((item) => {
      const data = object(item.keyword_data), serp = object(object(item.ranked_serp_element).serp_item);
      return { ...keywordRow(data), position: num(serp.rank_group), absolutePosition: num(serp.rank_absolute), url: str(serp.url), resultType: str(serp.type, 40), estimatedTraffic: num(serp.etv) };
    }),
  }),
  serp: (result: Record<string, unknown>) => ({
    checkUrl: str(result.check_url), resultsCount: num(result.se_results_count), features: Array.isArray(result.item_types) ? result.item_types.slice(0, 30) : [],
    items: items(result).filter((item) => item.type === "organic" || item.type === "featured_snippet" || item.type === "local_pack").slice(0, 100).map((item) => ({
      type: str(item.type, 40), position: num(item.rank_group), absolutePosition: num(item.rank_absolute), domain: str(item.domain, 253), title: str(item.title), url: str(item.url), description: str(item.description, 400),
    })),
  }),
  maps: (result: Record<string, unknown>) => ({
    checkUrl: str(result.check_url),
    items: items(result).slice(0, 100).map((item) => {
      const rating = object(item.rating);
      return { position: num(item.rank_group), title: str(item.title), domain: str(item.domain, 253), url: str(item.url), category: str(item.category, 120), address: str(item.address), phone: str(item.phone, 40), rating: num(rating.value), reviews: num(rating.votes_count), placeId: str(item.place_id, 200), cid: str(item.cid, 40), claimed: typeof item.is_claimed === "boolean" ? item.is_claimed : null };
    }),
  }),
  serpCompetitors: (result: Record<string, unknown>) => items(result).map((item) => ({
    domain: str(item.domain, 253), averagePosition: num(item.avg_position), medianPosition: num(item.median_position), visibility: num(item.visibility), rating: num(item.rating),
    estimatedTraffic: num(item.etv), keywordsCount: num(item.keywords_count), keywordsPositions: object(item.keywords_positions),
  })),
  backlinks: (result: Record<string, unknown>) => ({
    total: num(result.total_count),
    items: items(result).map((item) => ({ from: str(item.url_from), to: str(item.url_to), domainFrom: str(item.domain_from, 253), anchor: str(item.anchor, 300), dofollow: typeof item.dofollow === "boolean" ? item.dofollow : null, rank: num(item.rank), domainFromRank: num(item.domain_from_rank), firstSeen: str(item.first_seen, 40), lastSeen: str(item.last_seen, 40), isLost: item.is_lost === true })),
  }),
  referringDomains: (result: Record<string, unknown>) => ({
    total: num(result.total_count),
    items: items(result).map((item) => ({ domain: str(item.domain, 253), rank: num(item.rank), backlinks: num(item.backlinks), dofollowBacklinks: num(object(item.referring_links_attributes).dofollow) ?? null, firstSeen: str(item.first_seen, 40), spamScore: num(item.backlinks_spam_score) })),
  }),
  anchors: (result: Record<string, unknown>) => items(result).map((item) => ({ anchor: str(item.anchor, 300), backlinks: num(item.backlinks), referringDomains: num(item.referring_domains), firstSeen: str(item.first_seen, 40) })),
};
