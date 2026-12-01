/**
 * Search volume, difficulty, CPC and intent from DataForSEO Labs (keyword_overview).
 * Paid per request, so it is off unless DATAFORSEO_MODE is set, results are cached for 30 days
 * and daily request caps apply. "sandbox" returns the provider's sample data and is labelled as such.
 */
import type { Db } from "mongodb";
import { consumeRateLimit } from "@/lib/security/rate-limit";

export type KeywordMetrics = { volume: number | null; difficulty: number | null; cpc: number | null; intent: string | null };
export type MetricsMode = "live" | "sandbox";
export const MAX_KEYWORDS_PER_REQUEST = 700;
const CACHE_DAYS = 30, DAY = 86_400_000;
const COLLECTION = "seo_keyword_metrics";

export function dataForSeoMode(env: Record<string, string | undefined> = process.env): MetricsMode | null {
  const mode = env.DATAFORSEO_MODE?.trim().toLowerCase();
  return (mode === "live" || mode === "sandbox") && env.DATAFORSEO_LOGIN && env.DATAFORSEO_PASSWORD ? mode : null;
}

/** The provider takes at most 80 characters and 10 words per keyword, and answers in lower case. */
export function usableKeywords(keywords: string[]) {
  const clean = keywords.map((item) => item.replace(/\s+/g, " ").trim().toLowerCase()).filter((item) => item && item.length <= 80 && item.split(" ").length <= 10);
  return [...new Set(clean)].slice(0, MAX_KEYWORDS_PER_REQUEST);
}

const num = (value: unknown, max = Number.MAX_SAFE_INTEGER) => (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max ? value : null);
const object = (value: unknown) => (value && typeof value === "object" ? value as Record<string, unknown> : {});
const first = (value: unknown) => object(Array.isArray(value) ? value[0] : null);

export function parseKeywordOverview(payload: unknown) {
  const root = object(payload), task = first(root.tasks);
  if (root.status_code !== 20000 || task.status_code !== 20000) throw new Error(`DataForSEO: ${String(task.status_message || root.status_message || "unexpected response").slice(0, 200)}`);
  const items = first(task.result).items;
  const found = new Map<string, KeywordMetrics>();
  for (const raw of Array.isArray(items) ? items : []) {
    const item = object(raw), info = object(item.keyword_info), intent = object(item.search_intent_info).main_intent;
    if (typeof item.keyword !== "string") continue;
    found.set(item.keyword.toLowerCase(), { volume: num(info.search_volume), difficulty: num(object(item.keyword_properties).keyword_difficulty, 100), cpc: num(info.cpc), intent: typeof intent === "string" ? intent.slice(0, 30) : null });
  }
  return { found, costUsd: num(root.cost) ?? 0 };
}

export type MetricsResult = { metrics: Record<string, KeywordMetrics>; mode: MetricsMode; costUsd: number; limited: boolean };

/** Returns null when the provider is switched off. Throws when the provider cannot answer. */
export async function keywordMetrics(db: Db, input: { keywords: string[]; countryCode: string; languageCode: string; organizationId: string }): Promise<MetricsResult | null> {
  const mode = dataForSeoMode();
  if (!mode) return null;
  const keywords = usableKeywords(input.keywords);
  const location = new Intl.DisplayNames(["en"], { type: "region" }).of(input.countryCode) || input.countryCode;
  const scope = { mode, countryCode: input.countryCode, languageCode: input.languageCode };
  const cached = await db.collection(COLLECTION).find({ ...scope, keyword: { $in: keywords }, expiresAt: { $gt: new Date() } }).toArray();
  const metrics: Record<string, KeywordMetrics> = {};
  const known = new Set<string>();
  for (const row of cached) { known.add(String(row.keyword)); if (row.metrics) metrics[String(row.keyword)] = row.metrics as KeywordMetrics; }
  const missing = keywords.filter((item) => !known.has(item));
  if (!missing.length) return { metrics, mode, costUsd: 0, limited: false };

  // Each request costs money: cap it per workspace and across the whole app.
  for (const [bucket, identity, fallback] of [["dataforseo-workspace", input.organizationId, 20], ["dataforseo-all", "all", 200]] as const) {
    const configured = Number(bucket === "dataforseo-all" ? process.env.DATAFORSEO_DAILY_REQUESTS : process.env.DATAFORSEO_DAILY_REQUESTS_PER_WORKSPACE);
    const max = Number.isInteger(configured) && configured > 0 ? configured : fallback;
    if (!(await consumeRateLimit(db, bucket, identity, max, DAY)).allowed) return { metrics, mode, costUsd: 0, limited: true };
  }

  const host = mode === "live" ? "api.dataforseo.com" : "sandbox.dataforseo.com";
  const response = await fetch(`https://${host}/v3/dataforseo_labs/google/keyword_overview/live`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${process.env.DATAFORSEO_LOGIN}:${process.env.DATAFORSEO_PASSWORD}`).toString("base64")}`, "Content-Type": "application/json" },
    body: JSON.stringify([{ keywords: missing, location_name: location, language_code: input.languageCode }]),
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  const payload = await response.json().catch(() => null);
  const { found, costUsd } = parseKeywordOverview(payload);
  const expiresAt = new Date(Date.now() + CACHE_DAYS * DAY);
  // Keywords the provider knows nothing about are cached too, so they are not paid for again.
  await Promise.all(missing.map((keyword) => {
    const value = found.get(keyword) ?? null;
    if (value) metrics[keyword] = value;
    return db.collection(COLLECTION).updateOne({ ...scope, keyword }, { $set: { metrics: value, expiresAt, fetchedAt: new Date() } }, { upsert: true });
  }));
  return { metrics, mode, costUsd, limited: false };
}
