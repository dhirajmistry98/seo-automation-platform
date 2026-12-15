/**
 * MCP tools backed by SEO Studio's existing dashboard collections and integration helpers.
 * Site access is checked here for every call; callers must never pass a website document
 * directly from an untrusted MCP argument.
 */
import type { Db, Document, WithId } from "mongodb";
import { after } from "next/server";
import { findAccessibleWebsite } from "@/lib/organizations";
import { analyticsRealtime, analyticsReport, businessUpdates, inspectUrls, searchConsolePerformance, searchOpportunities } from "@/lib/mcp/google-data";
import { dataForSeo, estimateBacklinks, estimateLabs, locationName, paidResearchStatus, parse, PRICES } from "@/lib/mcp/paid-research";
import { fetchBacklinkSummary } from "@/lib/integrations/dataforseo-backlinks";
import { keywordMetrics } from "@/lib/integrations/dataforseo";
import { freeRankPositions } from "@/lib/integrations/free-research";
import { parseRankTrackingFrequency, parseRankTrackingLanguageCode, parseRankTrackingLocationCode, parseRankTrackingDevice, getRankTrackingKeywords, nextRankTrackingAt } from "@/lib/seo/rank-schedule";
import { keywordKey, parseKeywords, parseNote, parseTags, MAX_KEYWORDS_PER_ADD, MAX_KEYWORDS_PER_SITE } from "@/lib/seo/keyword-lists";
import { ensureSeoIndexes } from "@/lib/seo/indexes";
import { queueCrawl } from "@/lib/seo/crawl-queue";
import { processNextCrawlJob } from "@/lib/seo/crawl-worker";
import { searchPlaces } from "@/lib/seo/maps-rank";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { BILLABLE_TOOLS, CATALOG_TOOL_NAMES, CONFIRMATION_TOOLS, RESEARCH_TOOLS, WRITE_TOOLS } from "./catalog-definitions";
export { ALL_WRITE_TOOLS, BILLABLE_TOOLS, CATALOG_TOOLS, CATALOG_TOOL_NAMES, CONFIRMATION_TOOLS, RESEARCH_TOOLS, WRITE_TOOLS } from "./catalog-definitions";

type Site = WithId<Document> & { domain: string; organizationId?: unknown; [key: string]: unknown };
type Args = Record<string, unknown>;



export function confirmationResult(name: string, args: Args) {
  if (!CONFIRMATION_TOOLS.has(name) || args.confirmed === true) return null;
  const limit = Math.max(1, Math.min(100, Number.isInteger(args.limit) ? Number(args.limit) : 50));
  const keywordCount = Array.isArray(args.keywords) ? Math.min(args.keywords.length, 50) : 1;
  const estimatedCostUsd = name === "get_backlinks_overview" ? estimateBacklinks(1, 1)
    : name === "get_backlinks_profile" ? estimateBacklinks(2, limit * 2)
      : name === "search_local_businesses" ? PRICES.placesTextSearch
        : name === "research_keywords" || name === "find_serp_competitors" ? estimateLabs(100)
          : name === "get_keyword_metrics" ? estimateLabs(keywordCount)
            : name === "get_domain_overview" ? estimateLabs(1)
              : name === "get_domain_keyword_suggestions" || name === "get_ranked_keywords" ? estimateLabs(limit)
                // Twenty results are two result pages.
                : name === "get_serp_results" ? PRICES.serpLive * 2
                  : name === "get_local_serp_results" ? PRICES.mapsLive
                    : 0;
  return { confirmationRequired: true, tool: name, estimatedCostUsd, currency: "USD", note: estimatedCostUsd ? "This is an estimate; the provider may charge a different amount. No provider request or write was made." : "No provider request or write was made. Confirm to proceed." };
}

const cleanString = (value: unknown, max = 500) => typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
function cleanDomain(value: unknown) {
  if (typeof value !== "string" || value.length > 253) return "";
  const host = value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/, 1)[0].replace(/\.$/, "");
  return /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(host) && host.includes(".") && !host.includes("..") ? host : "";
}
/** MCP clients send lists; the dashboard parsers take one keyword per line and comma-separated tags. */
const keywordsFrom = (value: unknown) => parseKeywords(Array.isArray(value) ? value.filter((item) => typeof item === "string").join("\n") : value);
const tagsFrom = (value: unknown) => parseTags(Array.isArray(value) ? value.filter((item) => typeof item === "string").join(",") : value);
const bounded = (value: unknown, fallback: number, max: number) => Number.isInteger(value) ? Math.max(1, Math.min(max, Number(value))) : fallback;
const own = (site: Site) => ({ organizationId: site.organizationId, websiteDomain: site.domain });
const auditSafe = (row: Document) => Object.fromEntries(Object.entries(row).filter(([key]) => !["_id", "organizationId", "websiteDomain", "ownerId", "userId", "createdBy", "actorId"].includes(key)));

function permissionFor(name: string) {
  if (name === "run_site_audit") return "audit.run" as const;
  if (name === "update_project_context" || name === "create_rank_tracker" || name === "add_rank_tracking_keywords" || name === "remove_rank_tracking_keywords") return "websites.manage" as const;
  if (name === "save_keywords" || name === "run_rank_tracker" || BILLABLE_TOOLS.has(name) || name === "research_keywords" || name === "get_keyword_metrics") return "research.run" as const;
  return "reports.read" as const;
}

function providerTask(args: Args, site: Site) {
  const countryCode = typeof args.countryCode === "string" && /^[A-Za-z]{2}$/.test(args.countryCode) ? args.countryCode.toUpperCase() : String(site.rankTrackingCountryCode || "IN").toUpperCase();
  const languageCode = typeof args.languageCode === "string" && /^[A-Za-z]{2,3}$/.test(args.languageCode) ? args.languageCode.toLowerCase() : String(site.rankTrackingLanguageCode || "en").toLowerCase();
  const askedCountry = typeof args.countryCode === "string" && /^[A-Za-z]{2}$/.test(args.countryCode);
  const location_name = locationName(countryCode, args.locationName ?? (askedCountry ? undefined : site.rankTrackingLocationName));
  return { countryCode, location_name, language_code: languageCode };
}

/** What DataForSEO accepts: it rejects or ignores our own field names. */
const marketTask = (args: Args, site: Site) => { const { location_name, language_code } = providerTask(args, site); return { location_name, language_code }; };

async function auditBillable(db: Db, userId: string, site: Site, tool: string, costUsd: number, mode?: string) {
  await db.collection("audit_logs").insertOne({ ownerId: userId, userId, actorId: userId, organizationId: site.organizationId, websiteDomain: site.domain, action: "seo.mcp.billable_research", tool, provider: "DataForSEO", mode, actualCostUsd: costUsd, createdAt: new Date() });
}

async function paid(db: Db, userId: string, site: Site, name: string, path: string, task: Args, parser: (result: Record<string, unknown>) => unknown) {
  const result = await dataForSeo(db, site.organizationId, path, task);
  await auditBillable(db, userId, site, name, result.costUsd, result.mode);
  return { domain: site.domain, targetDomain: task.target ?? site.domain, provider: "DataForSEO", mode: result.mode, actualCostUsd: result.costUsd, fetchedAt: new Date().toISOString(), data: parser(result.result) };
}

export async function runCatalogTool(db: Db, userId: string, scopes: string[], name: string, args: Args) {
  if (!CATALOG_TOOL_NAMES.has(name)) throw new Error("Unknown tool.");
  if (name === "whoami") return { userId, scopes: [...scopes].sort(), authenticated: true };
  if (name === "list_projects") {
    const { ensurePersonalOrganization, getOrganizationMemberships, hasOrganizationPermission } = await import("@/lib/organizations");
    await ensurePersonalOrganization(db, userId);
    const memberships = await getOrganizationMemberships(db, userId), ids = memberships.map((item) => item.organizationId);
    const rows = await db.collection("websites").find({ $or: [...(ids.length ? [{ organizationId: { $in: ids } }] : []), { ownerId: userId, organizationId: { $exists: false } }] }).project({ domain: 1, name: 1, verifiedAt: 1, organizationId: 1, ownerId: 1, targetCountry: 1, primaryKeywords: 1, _id: 0 }).limit(100).toArray();
    return { projects: rows.flatMap((site) => { const membership = memberships.find((item) => String(item.organizationId) === String(site.organizationId)); const role = site.organizationId ? membership?.role : site.ownerId === userId ? "owner" : undefined; return hasOrganizationPermission(role, "websites.read") ? [{ domain: site.domain, name: site.name || site.domain, verified: Boolean(site.verifiedAt), targetCountry: site.targetCountry || null, primaryKeywords: Array.isArray(site.primaryKeywords) ? site.primaryKeywords.slice(0, 30) : [] }] : []; }) };
  }
  if (RESEARCH_TOOLS.has(name) && !scopes.includes("seo:research")) throw new Error("This AI client was not approved for SEO research. Reconnect and grant the research scope.");
  if (WRITE_TOOLS.has(name) && !scopes.includes("seo:write")) throw new Error("This AI client does not have the SEO write scope. Reconnect and approve SEO Studio write access.");
  const domain = cleanDomain(args.domain);
  if (!domain) throw new Error("Pass a valid domain returned by list_projects or list_websites.");
  const permission = permissionFor(name);
  const access = await findAccessibleWebsite(db, userId, domain, permission);
  if (!access.website || access.website.active === false) throw new Error("Website not found or this account does not have the required permission.");
  const site = access.website as Site;
  if (CONFIRMATION_TOOLS.has(name) && args.confirmed !== true) return confirmationResult(name, args);
  const scope = own(site);

  if (name === "get_project_context") return { domain, name: site.name || domain, context: site.projectContext ?? null, market: site.targetCountry ?? null, language: site.targetLanguage ?? null, primaryKeywords: Array.isArray(site.primaryKeywords) ? site.primaryKeywords : [], competitors: Array.isArray(site.competitorDomains) ? site.competitorDomains : [], updatedAt: site.projectContextUpdatedAt ?? site.updatedAt ?? null };
  if (name === "update_project_context") {
    const input = args.context && typeof args.context === "object" && !Array.isArray(args.context) ? args.context as Args : null;
    if (!input || !Object.keys(input).length) throw new Error("Pass at least one project context field to update.");
    const allowed = ["brandName", "businessType", "targetCountry", "targetLanguage", "audience", "positioning", "goals", "competitors", "keyPages", "notes"];
    const context: Args = {};
    for (const key of allowed) {
      if (!(key in input)) continue;
      const value = input[key];
      if (["competitors", "keyPages"].includes(key)) {
        if (!Array.isArray(value) || value.length > 30 || value.some((item) => typeof item !== "string")) throw new Error(`${key} must be an array of up to 30 text values.`);
        context[key] = value.map((item) => cleanString(item, 300)).filter(Boolean);
      } else {
        if (typeof value !== "string") throw new Error(`${key} must be text.`);
        context[key] = cleanString(value, key === "notes" ? 2000 : 500);
      }
    }
    if (!Object.keys(context).length) throw new Error(`Use one or more supported fields: ${[...allowed].join(", ")}.`);
    const now = new Date();
    const current = site.projectContext && typeof site.projectContext === "object" ? site.projectContext as Args : {};
    await db.collection("websites").updateOne({ _id: site._id, domain, organizationId: site.organizationId }, { $set: { projectContext: { ...current, ...context }, projectContextUpdatedAt: now, projectContextUpdatedBy: userId, updatedAt: now } });
    await db.collection("audit_logs").insertOne({ ownerId: userId, userId, actorId: userId, organizationId: site.organizationId, websiteDomain: domain, action: "seo.project_context.updated", fields: Object.keys(context), createdAt: now });
    return { domain, updated: true, fields: Object.keys(context), updatedAt: now };
  }

  if (name === "get_search_console_performance") return searchConsolePerformance(db, site, args);
  if (name === "get_search_opportunities") return searchOpportunities(db, site, args);
  if (name === "inspect_urls") return inspectUrls(db, site, args);
  if (name.startsWith("get_google_analytics_")) {
    if (name === "get_google_analytics_realtime") return analyticsRealtime(db, site, args);
    const view = name.slice("get_google_analytics_".length);
    return analyticsReport(db, site, view, args);
  }

  if (name === "get_audit_issues") {
    const filter: Args = { ...scope, status: "open" };
    if (["critical", "warning", "notice"].includes(String(args.severity))) filter.severity = args.severity;
    const limit = bounded(args.limit, 50, 100);
    const [total, rows] = await Promise.all([db.collection("seo_issues").countDocuments(filter), db.collection("seo_issues").find(filter, { projection: { _id: 0, ruleId: 1, title: 1, severity: 1, description: 1, recommendation: 1, evidence: 1, pageUrl: 1, lastDetectedAt: 1, firstDetectedAt: 1 } }).sort({ lastDetectedAt: -1 }).limit(limit).toArray()]);
    return { domain, totalOpen: total, returned: rows.length, issues: rows };
  }
  if (name === "get_audit_pages") {
    const audit = await db.collection("seo_audits").findOne({ ...scope, status: "completed" }, { sort: { startedAt: -1 }, projection: { auditId: 1, status: 1, startedAt: 1, completedAt: 1 } });
    if (!audit?.auditId) return { domain, available: false, note: "No saved audit pages were found." };
    const pages = await db.collection("seo_pages").find({ ...scope, auditId: audit.auditId }, { projection: { _id: 0, url: 1, status: 1, title: 1, description: 1, canonical: 1, robots: 1, headings: 1, wordCount: 1, crawledAt: 1 } }).sort({ crawledAt: -1 }).limit(bounded(args.limit, 50, 100)).toArray();
    return { domain, auditId: audit.auditId, auditStatus: audit.status, startedAt: audit.startedAt, completedAt: audit.completedAt, count: pages.length, pages };
  }
  if (name === "get_audit_status") {
    const [job, audit] = await Promise.all([db.collection("seo_crawl_jobs").findOne(scope, { sort: { createdAt: -1 }, projection: { _id: 0, jobId: 1, auditId: 1, status: 1, progress: 1, error: 1, createdAt: 1, updatedAt: 1, startedAt: 1, completedAt: 1 } }), db.collection("seo_audits").findOne(scope, { sort: { startedAt: -1 }, projection: { _id: 0, auditId: 1, status: 1, score: 1, pageCount: 1, issueCounts: 1, startedAt: 1, completedAt: 1 } })]);
    return { domain, job: job ?? null, audit: audit ?? null };
  }
  if (name === "run_site_audit") {
    if (!site.verifiedAt) throw new Error("Verify website ownership in SEO Studio before running a crawl.");
    const queued = await queueCrawl(db, site, userId, domain);
    if (!queued.ok) throw new Error(queued.error);
    if (queued.needsWorker) {
      // Runs after the reply is sent. The saved job stays visible and can be retried.
      const work = () => processNextCrawlJob(db, { jobId: queued.jobId }).catch(() => undefined);
      try { after(work); } catch { void work(); }
    }
    const job = await db.collection("seo_crawl_jobs").findOne({ ...scope, jobId: queued.jobId }, { projection: { _id: 0, jobId: 1, auditId: 1, status: 1, progress: 1, error: 1, createdAt: 1, updatedAt: 1 } });
    return { domain, ...(job ?? queued), note: "Audit status is saved in this project; call get_audit_status to refresh it." };
  }

  if (name === "list_saved_keywords") {
    const filter: Args = scope;
    if (args.tag) filter.tags = cleanString(args.tag, 60);
    const keywords = await db.collection("seo_keyword_lists").find(filter, { projection: { _id: 0, keyword: 1, tags: 1, note: 1, createdAt: 1, updatedAt: 1 } }).sort({ createdAt: -1 }).limit(bounded(args.limit, 100, 500)).toArray();
    return { domain, count: keywords.length, keywords };
  }
  if (name === "save_keywords") {
    await ensureSeoIndexes(db);
    const keywords = keywordsFrom(args.keywords).slice(0, MAX_KEYWORDS_PER_ADD);
    if (!keywords.length) throw new Error(`Pass between one and ${MAX_KEYWORDS_PER_ADD} valid keywords.`);
    const collection = db.collection("seo_keyword_lists");
    const existing = await collection.countDocuments(scope);
    if (existing + keywords.length > MAX_KEYWORDS_PER_SITE) throw new Error(`This website can store up to ${MAX_KEYWORDS_PER_SITE} keywords.`);
    const tags = tagsFrom(args.tags), note = parseNote(args.note), now = new Date();
    for (const keyword of keywords) await collection.updateOne({ ...scope, keywordKey: keywordKey(keyword) }, { $setOnInsert: { keyword, note, createdBy: userId, createdAt: now }, $addToSet: { tags: { $each: tags } } }, { upsert: true });
    await db.collection("audit_logs").insertOne({ ownerId: userId, userId, actorId: userId, organizationId: site.organizationId, websiteDomain: domain, action: "seo.keywords.saved", count: keywords.length, createdAt: now });
    return { domain, saved: keywords.length, keywords };
  }
  if (name === "get_business_profile") {
    const report = await db.collection("google_business_profile_reports").findOne(scope, { sort: { generatedAt: -1 }, projection: { _id: 0, locationName: 1, startDate: 1, endDate: 1, report: 1, generatedAt: 1, source: 1 } });
    return report ? { domain, available: true, ...report } : { domain, available: false, note: "No saved Business Profile report was found for this website." };
  }
  if (name === "get_business_reviews") {
    const report = await db.collection("google_business_profile_review_reports").findOne(scope, { sort: { generatedAt: -1 }, projection: { _id: 0, locationName: 1, averageRating: 1, totalReviewCount: 1, nextPageToken: 1, generatedAt: 1, source: 1 } });
    if (!report) return { domain, available: false, note: "No saved Business Profile review report was found." };
    const reviews = await db.collection("google_business_profile_reviews").find({ ...scope, locationName: report.locationName }, { projection: { _id: 0, name: 1, reviewer: { displayName: 1, isAnonymous: 1 }, starRating: 1, comment: 1, createTime: 1, updateTime: 1, reviewReply: { comment: 1, updateTime: 1 } } }).sort({ createTime: -1 }).limit(bounded(args.limit, 50, 100)).toArray();
    return { domain, available: true, report, count: reviews.length, reviews };
  }
  if (name === "get_business_updates") {
    try { return { ...(await businessUpdates(db, site, args)), available: true }; }
    catch (error) { return { domain, available: false, note: error instanceof Error ? error.message.slice(0, 240) : "Business Profile updates could not be read." }; }
  }
  if (name === "get_google_business_questions") return { domain, available: false, questions: [], note: "Google retired the Business Profile Q&A API in November 2025, so SEO Studio cannot read questions and answers." };
  if (name === "get_local_rank_grid") {
    const checks = await db.collection("maps_rank_checks").find({ websiteId: site._id, organizationId: site.organizationId }, { projection: { _id: 0, keyword: 1, business: 1, size: 1, spacingKm: 1, cells: 1, summary: 1, createdAt: 1 } }).sort({ createdAt: -1 }).limit(bounded(args.limit, 10, 20)).toArray();
    return { domain, available: checks.length > 0, checks };
  }
  if (name === "search_local_businesses") {
    const query = cleanString(args.query, 160);
    if (query.length < 3) throw new Error("Search query must be at least three characters.");
    const key = process.env.GOOGLE_MAPS_API_KEY?.trim();
    if (!key) throw new Error("Google Maps Places is not configured on this server.");
    const bias = typeof args.latitude === "number" && typeof args.longitude === "number" ? { lat: args.latitude, lng: args.longitude, radiusMeters: 10_000 } : undefined;
    const places = await searchPlaces(key, query, bias);
    await auditBillable(db, userId, site, name, PRICES.placesTextSearch, "live");
    return { domain, provider: "Google Places API (New)", estimatedCostUsd: PRICES.placesTextSearch, fetchedAt: new Date().toISOString(), count: places.length, businesses: places };
  }
  if (name === "get_backlinks_overview") {
    const targetDomain = cleanDomain(args.targetDomain) || domain;
    if (!paidResearchStatus().configured) return { domain, targetDomain, available: false, note: "DataForSEO is not configured." };
    for (const [bucket, identity, max] of [["dataforseo-backlinks-workspace", String(site.organizationId), 5], ["dataforseo-backlinks-all", "all", 100]] as const) if (!(await consumeRateLimit(db, bucket, identity, max, 86_400_000)).allowed) throw new Error("The daily backlink research limit has been reached.");
    const found = await fetchBacklinkSummary(targetDomain);
    await auditBillable(db, userId, site, name, found.costUsd ?? estimateBacklinks(1, 1), paidResearchStatus().mode ?? undefined);
    return { domain, targetDomain, provider: "DataForSEO Backlinks", summary: found.summary, actualCostUsd: found.costUsd, fetchedAt: new Date().toISOString() };
  }
  if (name === "get_backlinks_profile") {
    const target = cleanDomain(args.targetDomain) || domain, limit = bounded(args.limit, 50, 100);
    const [links, referringDomains] = await Promise.all([
      dataForSeo(db, site.organizationId, "backlinks/backlinks/live", { target, limit, order_by: ["rank,desc"] }),
      dataForSeo(db, site.organizationId, "backlinks/referring_domains/live", { target, limit, order_by: ["rank,desc"] }),
    ]);
    const cost = links.costUsd + referringDomains.costUsd;
    await auditBillable(db, userId, site, name, cost, links.mode);
    return { domain, targetDomain: target, provider: "DataForSEO Backlinks", mode: links.mode, actualCostUsd: cost, fetchedAt: new Date().toISOString(), backlinks: parse.backlinks(links.result), referringDomains: parse.referringDomains(referringDomains.result) };
  }
  if (name === "get_rank_tracker") {
    const reports = await db.collection("seo_research_reports").find({ ...scope, kind: "rank" }, { projection: { _id: 0, countryCode: 1, countryName: 1, languageCode: 1, device: 1, provider: 1, source: 1, fetchedAt: 1, result: 1 } }).sort({ fetchedAt: -1 }).limit(10).toArray();
    return { domain, configuration: { enabled: Boolean(site.rankTrackingFrequency && site.rankTrackingFrequency !== "manual"), keywords: getRankTrackingKeywords(site.primaryKeywords), frequency: site.rankTrackingFrequency || "manual", countryCode: site.rankTrackingCountryCode || null, countryName: site.rankTrackingCountryName || null, locationName: site.rankTrackingLocationName || null, languageCode: site.rankTrackingLanguageCode || "en", device: site.rankTrackingDevice || "desktop", nextRunAt: site.nextScheduledRankTrackingAt || null, lastRunAt: site.lastRankTrackingAt || null, lastStatus: site.lastRankTrackingStatus || null }, reports: reports.map((row) => ({ ...auditSafe(row), result: Array.isArray(row.result) ? row.result.slice(0, 100) : [] })) };
  }
  if (name === "estimate_rank_tracker_cost") return { domain, trackedKeywords: getRankTrackingKeywords(site.primaryKeywords).length, frequency: site.rankTrackingFrequency || "manual", seoStudioFeeUsd: 0, provider: "Google Search Console", providerFeeEstimateUsd: 0, note: "SEO Studio does not charge separately for these first-party Search Console checks. Google API quotas and applicable Google account terms still apply." };
  if (name === "create_rank_tracker" || name === "add_rank_tracking_keywords" || name === "remove_rank_tracking_keywords") {
    const incoming = keywordsFrom(args.keywords).slice(0, 10);
    if (!incoming.length) throw new Error("Pass one to ten valid keywords.");
    const current = getRankTrackingKeywords(site.primaryKeywords);
    // The tracker follows the first ten primary keywords; the rest belong to the website and are kept.
    const saved = Array.isArray(site.primaryKeywords) ? site.primaryKeywords.filter((item): item is string => typeof item === "string") : [];
    const has = (list: string[], item: string) => list.some((other) => other.toLowerCase() === item.toLowerCase());
    const added = incoming.filter((item) => !has(current, item));
    if (name === "add_rank_tracking_keywords" && current.length + added.length > 10) throw new Error(`The tracker holds 10 keywords and has ${current.length}. Remove some first.`);
    const keywords = name === "create_rank_tracker" ? incoming : name === "add_rank_tracking_keywords" ? [...current, ...added] : current.filter((item) => !has(incoming, item));
    const primaryKeywords = name === "remove_rank_tracking_keywords" ? saved.filter((item) => !has(incoming, item)) : [...keywords, ...saved.filter((item) => !has(keywords, item))];
    const set: Args = { primaryKeywords, updatedAt: new Date(), updatedBy: userId };
    if (name === "create_rank_tracker") {
      const frequency = parseRankTrackingFrequency(args.frequency) ?? (parseRankTrackingFrequency(site.rankTrackingFrequency) || "manual");
      const language = parseRankTrackingLanguageCode(args.languageCode) || parseRankTrackingLanguageCode(site.rankTrackingLanguageCode) || "en";
      const device = parseRankTrackingDevice(args.device) || parseRankTrackingDevice(site.rankTrackingDevice) || "desktop";
      const countryCode = typeof args.countryCode === "string" && /^[A-Za-z]{2}$/.test(args.countryCode) ? args.countryCode.toUpperCase() : String(site.rankTrackingCountryCode || "IN").toUpperCase();
      const locationCode = parseRankTrackingLocationCode(args.locationCode) || parseRankTrackingLocationCode(site.rankTrackingLocationCode);
      set.rankTrackingFrequency = frequency; set.rankTrackingLanguageCode = language; set.rankTrackingDevice = device; set.rankTrackingCountryCode = countryCode;
      if (typeof args.countryName === "string") set.rankTrackingCountryName = cleanString(args.countryName, 120);
      if (typeof args.locationName === "string") set.rankTrackingLocationName = cleanString(args.locationName, 255);
      if (locationCode) set.rankTrackingLocationCode = locationCode;
      set.nextScheduledRankTrackingAt = nextRankTrackingAt(frequency);
    }
    const updated = await db.collection("websites").updateOne({ _id: site._id, domain, organizationId: site.organizationId }, { $set: set });
    if (!updated.matchedCount) throw new Error("Website settings changed; reload the project and try again.");
    await db.collection("audit_logs").insertOne({ ownerId: userId, userId, actorId: userId, organizationId: site.organizationId, websiteDomain: domain, action: `seo.rank_tracker.${name}`, keywords, createdAt: new Date() });
    return { domain, updated: true, keywords, trackedKeywordCount: keywords.length, frequency: set.rankTrackingFrequency ?? site.rankTrackingFrequency ?? "manual", nextRunAt: set.nextScheduledRankTrackingAt ?? site.nextScheduledRankTrackingAt ?? null };
  }
  if (name === "run_rank_tracker") {
    const keywords = getRankTrackingKeywords(site.primaryKeywords);
    if (!keywords.length) throw new Error("Add keywords to the rank tracker first.");
    const rows = await freeRankPositions(db, site.organizationId, domain, keywords);
    if (!rows) throw new Error("Connect Search Console and verify the website's Search Console property before running rank tracking.");
    const fetchedAt = new Date();
    const report = { ownerId: userId, userId, organizationId: site.organizationId, websiteDomain: domain, kind: "rank", provider: "Google Search Console", source: "mcp", countryCode: site.rankTrackingCountryCode || "IN", countryName: site.rankTrackingCountryName || null, locationCode: site.rankTrackingLocationCode || null, locationName: site.rankTrackingLocationName || null, languageCode: site.rankTrackingLanguageCode || "en", device: site.rankTrackingDevice || "desktop", fetchedAt, rowCount: rows.length, result: rows };
    await db.collection("seo_research_reports").insertOne(report);
    await db.collection("websites").updateOne({ _id: site._id, domain, organizationId: site.organizationId }, { $set: { lastRankTrackingAt: fetchedAt, lastRankTrackingStatus: "completed", updatedAt: fetchedAt } });
    await db.collection("audit_logs").insertOne({ ownerId: userId, userId, actorId: userId, organizationId: site.organizationId, websiteDomain: domain, action: "seo.rank_tracker.run", keywordCount: rows.length, createdAt: fetchedAt });
    return { domain, provider: "Google Search Console", fetchedAt, keywordCount: rows.length, results: rows, note: "Positions are averages reported by Search Console, not live location-specific Google rankings." };
  }

  if (name === "research_keywords") {
    const keywords = Array.isArray(args.keywords) ? args.keywords.map((value) => cleanString(value, 80)).filter(Boolean).slice(0, 50) : [];
    if (!keywords.length) throw new Error("Pass at least one keyword.");
    return paid(db, userId, site, name, "dataforseo_labs/google/keyword_ideas/live", { keywords, ...marketTask(args, site), include_seed_keyword: true, limit: 100 }, parse.keywordIdeas);
  }
  if (name === "get_keyword_metrics") {
    const keywords = Array.isArray(args.keywords) ? args.keywords.map((value) => cleanString(value, 80)).filter(Boolean).slice(0, 50) : [];
    if (!keywords.length) throw new Error("Pass at least one keyword.");
    const market = providerTask(args, site);
    const result = await keywordMetrics(db, { keywords, countryCode: market.countryCode, languageCode: market.language_code, organizationId: String(site.organizationId) });
    if (!result) return { domain, available: false, note: "DataForSEO keyword metrics are not configured." };
    await auditBillable(db, userId, site, name, result.costUsd, result.mode);
    return { domain, provider: "DataForSEO Labs", mode: result.mode, actualCostUsd: result.costUsd, limited: result.limited, metrics: result.metrics, fetchedAt: new Date().toISOString() };
  }
  if (["get_domain_overview", "get_domain_keyword_suggestions", "get_ranked_keywords"].includes(name)) {
    const target = cleanDomain(args.targetDomain) || domain, limit = bounded(args.limit, 50, 100);
    const path = name === "get_domain_overview" ? "dataforseo_labs/google/domain_rank_overview/live" : name === "get_domain_keyword_suggestions" ? "dataforseo_labs/google/keywords_for_site/live" : "dataforseo_labs/google/ranked_keywords/live";
    const task: Args = name === "get_domain_overview" ? { target, ...marketTask(args, site) } : { target, ...marketTask(args, site), limit, include_clickstream_data: false };
    const parser = name === "get_domain_overview" ? (value: Record<string, unknown>) => parse.domainOverview(value) : name === "get_domain_keyword_suggestions" ? (value: Record<string, unknown>) => parse.keywordsForSite(value).slice(0, limit) : (value: Record<string, unknown>) => parse.rankedKeywords(value);
    return paid(db, userId, site, name, path, task, parser);
  }
  if (name === "get_serp_results" || name === "get_local_serp_results") {
    const keyword = cleanString(args.keyword, 200);
    if (keyword.length < 2) throw new Error("Pass a search phrase of at least two characters.");
    const local = name === "get_local_serp_results";
    const path = local ? "serp/google/maps/live/advanced" : "serp/google/organic/live/advanced";
    return paid(db, userId, site, name, path, { keyword, ...marketTask(args, site), depth: 20 }, local ? parse.maps : parse.serp);
  }
  if (name === "find_serp_competitors") {
    const keywords = Array.isArray(args.keywords) ? args.keywords.map((value) => cleanString(value, 80)).filter(Boolean).slice(0, 20) : [];
    if (!keywords.length) throw new Error("Pass one or more seed topics.");
    return paid(db, userId, site, name, "dataforseo_labs/google/serp_competitors/live", { keywords, ...marketTask(args, site), limit: 100 }, parse.serpCompetitors);
  }
  throw new Error("This tool is not implemented.");
}

