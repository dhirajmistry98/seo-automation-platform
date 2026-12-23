/** One keyword goal: how well a live page targets a keyword, where Google shows it today, and what to change. Shared by the "Rank a page" tool and the AI agent. */
import type { Db } from "mongodb";
import { auditHtml } from "@/lib/seo/audit";
import { fetchPublicHtml } from "@/lib/seo/crawler";
import { analyzeKeywordTargeting } from "@/lib/seo/keyword-optimizer";
import { QUESTION_PREFIXES, fetchKeywordMetrics, googleSuggest, searchConsoleLookup } from "@/lib/integrations/free-research";
import { findAccessibleWebsite } from "@/lib/organizations";

export function parseUrl(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value.trim()) ? value.trim() : `https://${value.trim()}`);
    if (!["http:", "https:"].includes(url.protocol) || !url.hostname.includes(".")) return null;
    url.hash = "";
    return url;
  } catch { return null; }
}

type GoogleStatus = "ranking" | "not_ranking" | "not_connected" | "no_property" | "api_error" | "not_your_site";
/** Google position for the keyword, with an explicit status so the UI never shows an unexplained blank. */
async function googleRanking(lookup: Awaited<ReturnType<typeof searchConsoleLookup>> | null, keyword: string, finalUrl: string, host: string) {
  const empty = { position: null as number | null, impressions: 0, clicks: 0, rankingPage: null as string | null, samePage: null as boolean | null };
  const result = (status: GoogleStatus, message: string, extra: Partial<typeof empty> = {}) => ({ connected: status === "ranking" || status === "not_ranking", status, message, ...empty, ...extra });
  if (!lookup) return result("not_your_site", `${host} is not one of your websites. Add and verify it to see its Google position.`);
  if (lookup.status !== "ok") return result(lookup.status, lookup.message);
  const fetched = await fetchKeywordMetrics(lookup.context, keyword);
  if ("error" in fetched) return result("api_error", fetched.error);
  const google = fetched.metrics;
  if (!google.impressions) return result("not_ranking", `No Google impressions for “${keyword}” in the last 28 days.`);
  const samePage = google.page ? new URL(google.page).pathname.replace(/\/+$/, "") === new URL(finalUrl).pathname.replace(/\/+$/, "") : null;
  return result("ranking", `Average position over the last 28 days.`, { position: google.position, impressions: google.impressions, clicks: google.clicks, rankingPage: google.page, samePage });
}

export class KeywordGoalError extends Error { constructor(message: string, readonly status = 400) { super(message); } }

export async function analyzeKeywordGoal(db: Db, userId: string, url: URL, keyword: string) {
  // Use the workspace website's market settings and Search Console when the user owns this domain.
  const host = url.hostname.toLowerCase();
  const { website } = await findAccessibleWebsite(db, userId, host.replace(/^www\./, ""), "reports.read").catch(() => ({ website: null }));
  const site = website ?? (host.startsWith("www.") ? null : (await findAccessibleWebsite(db, userId, `www.${host}`, "reports.read").catch(() => ({ website: null }))).website);
  const language = typeof site?.rankTrackingLanguageCode === "string" ? site.rankTrackingLanguageCode : "en";
  const country = typeof site?.rankTrackingCountryCode === "string" ? site.rankTrackingCountryCode : "IN";

  let html: string; let finalUrl: string; let headers: Headers;
  try { ({ html, finalUrl, headers } = await fetchPublicHtml(url.href, host)); }
  catch (error) { throw new KeywordGoalError(`Could not read that page: ${error instanceof Error ? error.message : "request failed"}`, 422); }

  const page = auditHtml(url.href, finalUrl, 200, html, headers, { primaryKeywords: [keyword] });
  const [related, questionBatches, gscLookup] = await Promise.all([
    googleSuggest(keyword, language, country),
    Promise.all(QUESTION_PREFIXES.slice(0, 7).map((prefix) => googleSuggest(`${prefix} ${keyword}`, language, country))),
    site ? searchConsoleLookup(db, site.organizationId, String(site.domain)) : Promise.resolve(null),
  ]);
  const relatedSearches = [...new Set(related.filter((item) => item.toLowerCase() !== keyword.toLowerCase()))].slice(0, 10);
  const questions = [...new Set(questionBatches.flat().filter((item) => /^(what|how|why|which|where|when|who|can|is|does|should|are)\b/i.test(item)))].slice(0, 10);
  const analysis = analyzeKeywordTargeting(page, html, keyword, relatedSearches, questions);
  const google = await googleRanking(gscLookup, keyword, finalUrl, host);
  const now = new Date();
  await db.collection("keyword_targets").updateOne(
    { userId, url: finalUrl, keyword: keyword.toLowerCase() },
    { $set: { updatedAt: now, organizationId: site?.organizationId ?? null }, $setOnInsert: { createdAt: now }, $push: { history: { $each: [{ at: now, score: analysis.score, position: google.position, googleStatus: google.status, googleMessage: google.message }], $slice: -60 } } } as never,
    { upsert: true },
  );
  return { url: finalUrl, keyword, checkedAt: now.toISOString(), market: { language, country }, google, relatedSearches, questions, ...analysis, page: { title: page.title, h1: page.headings.find((heading) => heading.level === 1)?.text ?? null, description: page.description ?? null } };
}
