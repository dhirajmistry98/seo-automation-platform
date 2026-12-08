/** Paid, opt-in domain backlink summary. Never infer provider totals from a crawl or a CSV sample. */
import { dataForSeoMode, type MetricsMode } from "./dataforseo";

export type BacklinkSummary = {
  rank: number | null;
  backlinks: number | null;
  referring_domains: number | null;
  referring_ips: number | null;
  backlinks_spam_score: number | null;
  broken_backlinks: number | null;
};

const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const first = (value: unknown) => object(Array.isArray(value) ? value[0] : null);
const count = (value: unknown, max = Number.MAX_SAFE_INTEGER) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max ? value : null;

export function parseBacklinkSummary(payload: unknown): { summary: BacklinkSummary; costUsd: number | null } {
  const root = object(payload), task = first(root.tasks);
  if (root.status_code !== 20000 || task.status_code !== 20000) throw new Error("The backlink provider could not complete this report.");
  const row = first(task.result);
  const summary: BacklinkSummary = {
    rank: count(row.rank, 100),
    backlinks: count(row.backlinks),
    referring_domains: count(row.referring_domains),
    referring_ips: count(row.referring_ips),
    backlinks_spam_score: count(row.backlinks_spam_score, 100),
    broken_backlinks: count(row.broken_backlinks),
  };
  if (summary.backlinks === null || summary.referring_domains === null) throw new Error("The backlink provider returned no domain totals.");
  return { summary, costUsd: count(root.cost) };
}

export async function fetchBacklinkSummary(domain: string, mode: MetricsMode = dataForSeoMode() ?? "live") {
  if (!/^[a-z0-9.-]{1,253}$/i.test(domain)) throw new Error("Invalid website domain.");
  const login = process.env.DATAFORSEO_LOGIN, password = process.env.DATAFORSEO_PASSWORD;
  if (!login || !password) throw new Error("DataForSEO is not configured.");
  const host = mode === "live" ? "api.dataforseo.com" : "sandbox.dataforseo.com";
  const response = await fetch(`https://${host}/v3/backlinks/summary/live`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${login}:${password}`).toString("base64")}`, "Content-Type": "application/json" },
    body: JSON.stringify([{ target: domain.replace(/^www\./i, ""), include_subdomains: true, exclude_internal_backlinks: true, backlinks_status_type: "live", rank_scale: "one_hundred" }]),
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error("The backlink provider is unavailable. Try again later.");
  return parseBacklinkSummary(await response.json().catch(() => null));
}
