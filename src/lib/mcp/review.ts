/**
 * Everything saved for one website, for a connected AI app: an overview that says what exists and what is
 * missing, and paged access to every row. Each query is limited to the website's organization and domain,
 * and only listed fields are returned, so credentials and other people's details cannot leak.
 * The caller must check that the user may read this website before calling.
 */
import type { Db, Document } from "mongodb";
import { completedAudits } from "../seo/audit-history.ts";

export type ReviewSite = { domain: string; organizationId?: unknown; [key: string]: unknown };
export const PAGE_SIZE = 50;
const PREVIEW = 8;

type Slice = { total: number; rows: Document[]; updatedAt: unknown };
type Area = { id: string; label: string; howToGet: string; read: (db: Db, site: ReviewSite, skip: number, limit: number) => Promise<Slice> };

const scopeOf = (site: ReviewSite) => ({ organizationId: site.organizationId, websiteDomain: site.domain });
const include = (fields: string[]) => ({ _id: 0, ...Object.fromEntries(fields.map((field) => [field, 1])) });
/** For reports whose fields vary: everything except who owns it. */
const OWNERSHIP = { _id: 0, organizationId: 0, websiteDomain: 0, ownerId: 0, userId: 0, createdBy: 0 };

/** Keeps one very large value from filling the AI's whole reply. */
export function trim(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return value.length > 600 ? `${value.slice(0, 600)}…` : value;
  if (value instanceof Date || value === null || typeof value !== "object") return value;
  if (depth > 4) return "…";
  if (Array.isArray(value)) return value.slice(0, 100).map((item) => trim(item, depth + 1));
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, trim(item, depth + 1)]));
}

function documents(id: string, label: string, howToGet: string, collection: string, dateField: string, fields: string[] | null, extra: Document = {}): Area {
  return { id, label, howToGet, read: async (db, site, skip, limit) => {
    const filter = { ...scopeOf(site), ...extra };
    const sorted = () => db.collection(collection).find(filter, { projection: fields ? include(fields) : OWNERSHIP }).sort({ [dateField]: -1 });
    const [total, rows, newest] = await Promise.all([db.collection(collection).countDocuments(filter), sorted().skip(skip).limit(limit).toArray(), sorted().limit(1).toArray()]);
    return { total, rows, updatedAt: newest[0]?.[dateField] ?? null };
  } };
}

/** The rows inside the newest Search Console report of one kind. */
function searchRows(id: string, label: string, dimension: "query" | "date"): Area {
  return { id, label, howToGet: "Connect Search Console under Integrations, then open SEO overview.", read: async (db, site, skip, limit) => {
    const [report] = await db.collection("google_search_console_reports").find({ ...scopeOf(site), dimension, country: { $in: ["", null] } }, { projection: include(["rows", "generatedAt", "startDate", "endDate"]) }).sort({ generatedAt: -1 }).limit(1).toArray();
    const all: Document[] = Array.isArray(report?.rows) ? report.rows : [];
    return { total: all.length, updatedAt: report?.generatedAt ?? null, rows: all.slice(skip, skip + limit).map((row) => ({ [dimension]: row.keys?.[0], clicks: row.clicks, impressions: row.impressions, ctr: row.ctr, position: row.position, periodStart: report.startDate, periodEnd: report.endDate })) };
  } };
}

/** Every row of the newest uploaded reports, one list, so paging reaches all of them. */
const importedRows: Area = { id: "research_imports", label: "Rows from uploaded research reports", howToGet: "Upload an export under Research.", read: async (db, site, skip, limit) => {
  const reports = await db.collection("seo_research_reports").find({ ...scopeOf(site), kind: { $in: ["import_keywords", "import_positions", "import_backlinks", "import_maps", "import_overview"] } }, { projection: include(["kind", "targetDomain", "provider", "countryCode", "observedDate", "result", "fetchedAt"]) }).sort({ fetchedAt: -1 }).limit(20).toArray();
  const rows: Document[] = reports.flatMap((report) => (Array.isArray(report.result) ? report.result : []).map((row: unknown) => ({ report: report.kind, targetDomain: report.targetDomain, provider: report.provider, country: report.countryCode, observedDate: report.observedDate, row })));
  return { total: rows.length, updatedAt: reports[0]?.fetchedAt ?? null, rows: rows.slice(skip, skip + limit) };
} };

const AREAS: Area[] = [
  { id: "audits", label: "Site audits", howToGet: "Run a site audit under Site audit.", read: async (db, site, skip, limit) => {
    const all = await completedAudits(db, scopeOf(site), 50);
    return { total: all.length, updatedAt: all[0]?.completedAt ?? null, rows: all.slice(skip, skip + limit).map((audit) => ({ score: audit.score, pageCount: audit.pageCount, issueCounts: audit.issueCounts, completedAt: audit.completedAt })) };
  } },
  documents("issues", "Open audit issues", "Run a site audit under Site audit.", "seo_issues", "lastDetectedAt", ["ruleId", "title", "severity", "description", "recommendation", "evidence", "pageUrl", "lastDetectedAt"], { status: "open" }),
  documents("tasks", "SEO tasks", "Create an action plan after an audit.", "seo_tasks", "updatedAt", ["title", "description", "severity", "pageUrl", "status", "dueDate", "updatedAt"]),
  { id: "pages", label: "Crawled pages", howToGet: "Run a site audit under Site audit.", read: async (db, site, skip, limit) => {
    const [latest] = await completedAudits(db, scopeOf(site), 1);
    // Only the newest crawl, so the same page is not counted once for every audit.
    const area = documents("pages", "", "", "seo_pages", "crawledAt", ["url", "status", "title", "description", "canonical", "robots", "headings", "wordCount", "crawledAt"], latest?.auditId ? { auditId: latest.auditId } : {});
    return area.read(db, site, skip, limit);
  } },
  documents("wordpress", "Published WordPress content", "Connect WordPress and sync.", "wordpress_content", "syncedAt", ["title", "url", "postType", "meta", "syncedAt"], { status: "publish" }),
  searchRows("search_queries", "Search Console queries", "query"),
  searchRows("search_daily", "Search Console daily totals", "date"),
  documents("analytics", "Google Analytics reports", "Connect Google Analytics and run a report.", "google_analytics_reports", "generatedAt", ["propertyId", "startDate", "endDate", "report.comparison", "report.landingPages", "generatedAt"]),
  documents("bing", "Bing performance (saved)", "Connect Bing Webmaster Tools and open Bing Search.", "seo_bing_performance_reports", "generatedAt", ["report", "generatedAt"]),
  documents("position_tracking", "Position tracking reports", "Run a report under Position tracking.", "seo_search_insights_reports", "generatedAt", ["filters", "report.totals", "report.previousTotals", "report.distribution", "report.tracked", "report.movements", "report.decay", "report.lowCtr", "report.brand", "report.period", "generatedAt"]),
  documents("field_speed", "Real-visitor speed (field data)", "Load field speed under Position tracking.", "seo_field_data_reports", "generatedAt", ["formFactor", "result", "generatedAt"]),
  documents("local_listings", "Local listing checks", "Check listings under Local SEO.", "seo_local_listings", "checkedAt", null),
  documents("keyword_lists", "Saved keyword lists", "Save keywords under Keyword lists.", "seo_keyword_lists", "createdAt", ["keyword", "tags", "note", "createdAt"]),
  documents("merchant", "Merchant Center reports", "Only needed for online shops. Connect Merchant Center and run a report.", "google_merchant_reports", "generatedAt", null),
  documents("business_profile", "Business Profile reports", "Only needed for businesses with a location. Connect Business Profile and run a report.", "google_business_profile_reports", "generatedAt", null),
  documents("business_profile_reviews", "Google Business Profile reviews", "Connect Business Profile and run the review report under Local SEO → Reviews.", "google_business_profile_review_reports", "generatedAt", ["locationName", "averageRating", "totalReviewCount", "generatedAt", "source"]),
  documents("business_profile_review_items", "Google Business Profile review details", "Run the review report under Local SEO → Reviews; Google returns reviews in pages of up to 50.", "google_business_profile_reviews", "updateTime", ["locationName", "reviewer.displayName", "starRating", "comment", "createTime", "updateTime", "reviewReply.comment", "reviewReply.updateTime"]),
  documents("pagespeed", "PageSpeed results", "Run PageSpeed under PageSpeed reports.", "pagespeed_results", "retrievedAt", null),
  documents("health_history", "Health score history", "Run a site audit under Site audit.", "seo_scores", "scoredAt", ["score", "components", "confidence", "scoredAt"]),
  documents("ai_readiness", "GEO, AEO and LLMO readiness", "Create a report under GEO, AEO & LLMO readiness.", "seo_visibility_reports", "calculatedAt", null),
  documents("ai_engine_results", "AI engine answers", "Run a check under AI visibility.", "ai_visibility_runs", "createdAt", ["questionCount", "summary", "results", "createdAt"]),
  documents("ai_answers", "AI answer checks", "Run a check under AI visibility.", "ai_answer_reports", "createdAt", ["brand", "summary", "createdAt"]),
  documents("backlinks", "Saved backlink checks", "Check backlinks under Backlinks.", "seo_backlinks", "checkedAt", null),
  importedRows,
  documents("competitors", "Competitor searches", "Ask your connected AI to find your competitors.", "seo_research_reports", "fetchedAt", ["query", "countryCode", "provider", "result", "fetchedAt"], { kind: "competitors" }),
];
export const AREA_IDS = AREAS.map((area) => area.id);

function settingsOf(site: ReviewSite) {
  return { domain: site.domain, name: site.name || site.domain, verified: Boolean(site.verifiedAt), primaryKeywords: site.primaryKeywords ?? [], competitorDomains: site.competitorDomains ?? [], rankTrackingCountry: site.rankTrackingCountryCode ?? null };
}

/** What exists for the website, what is missing, and the first rows of each area. */
export async function fullReview(db: Db, site: ReviewSite) {
  const areas = await Promise.all(AREAS.map(async (area) => {
    try {
      const slice = await area.read(db, site, 0, PREVIEW);
      return slice.total
        ? { area: area.id, label: area.label, status: "available" as const, total: slice.total, newest: slice.updatedAt, shownHere: slice.rows.length, more: slice.total > slice.rows.length, rows: slice.rows.map((row) => trim(row)) }
        : { area: area.id, label: area.label, status: "missing" as const, total: 0, howToGet: area.howToGet };
    } catch {
      // A read that failed must never be reported as "no data".
      return { area: area.id, label: area.label, status: "could_not_read" as const };
    }
  }));
  return {
    website: settingsOf(site),
    howToUse: "For every area with more=true, call get_site_data for that area, page by page, until hasMore is false. Then give advice. Tell the user which areas are missing or could not be read, and how old the data is.",
    available: areas.filter((area) => area.status === "available").map((area) => area.area),
    missing: areas.filter((area) => area.status === "missing").map((area) => area.area),
    couldNotRead: areas.filter((area) => area.status === "could_not_read").map((area) => area.area),
    areas,
  };
}

export async function areaPage(db: Db, site: ReviewSite, id: string, page: number) {
  const area = AREAS.find((item) => item.id === id);
  if (!area) throw new Error(`Unknown area. Choose one of: ${AREA_IDS.join(", ")}.`);
  const number = Number.isSafeInteger(page) && page > 0 ? Math.min(page, 1000) : 1;
  // Each Analytics report is large, so fewer of them fit in one reply.
  const size = id === "analytics" ? 5 : PAGE_SIZE;
  const slice = await area.read(db, site, (number - 1) * size, size);
  return { domain: site.domain, area: id, label: area.label, page: number, total: slice.total, newest: slice.updatedAt, hasMore: number * size < slice.total, rows: slice.rows.map((row) => trim(row)), ...(slice.total ? {} : { howToGet: area.howToGet }) };
}

export const REVIEW_PROMPT = (domain: string) => `Do a full SEO review of ${domain || "my website (ask me which one, using list_websites)"} with SEO Studio.
1. Call get_live_seo_data for live Search Console, Analytics and Bing figures, then get_full_seo_review for saved reports.
2. For every area with more=true, call get_site_data page by page until hasMore is false.
3. Call run_graded_report for a live check of the pages.
4. Only then give a plan to rank higher: the searches already close to the top and the page to improve for each (with new title, description and content points), pages seen but rarely clicked, technical fixes in order, keyword and backlink ideas, competitors and GEO improvements.
Use only the data returned. List every area that was missing or unreadable, say how old the data is, and never invent search volume, backlinks or traffic.`;
