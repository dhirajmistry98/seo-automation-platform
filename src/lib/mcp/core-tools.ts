import { consumeRateLimit } from "@/lib/security/rate-limit";
import { discoverCompetitors } from "@/lib/seo/competitor-discovery";
import { findAccessibleWebsite, ensurePersonalOrganization, getOrganizationMemberships, hasOrganizationPermission } from "@/lib/organizations";
import { loadKeywordStrategy } from "@/lib/seo/keyword-strategy-data";
import { retrieveContext } from "@/lib/ai/rag";
import { freeKeywordIdeas } from "@/lib/integrations/free-research";
import type { Db } from "mongodb";
import { AREA_IDS, areaPage, fullReview } from "@/lib/mcp/review";
import { gradeSite } from "@/lib/seo/grade-server";
import { liveData } from "@/lib/mcp/live";
import { ALL_WRITE_TOOLS, BILLABLE_TOOLS, CATALOG_TOOLS, CATALOG_TOOL_NAMES, confirmationResult, RESEARCH_TOOLS as CATALOG_RESEARCH_TOOLS, runCatalogTool, WRITE_TOOLS } from "@/lib/mcp/catalog";

import { AGENT_TOOLS, AGENT_TOOL_NAMES, runAgentTool } from "@/lib/agent/tools";

export const RESEARCH_TOOLS = new Set(["suggest_keyword_ideas", "discover_competitors", "run_graded_report", ...CATALOG_RESEARCH_TOOLS, ...AGENT_TOOLS.filter((tool) => tool.access === "research").map((tool) => tool.name)]);
/** Tools that change data or run work; clients need the seo:write scope. */
export const MCP_WRITE_TOOLS = new Set([...WRITE_TOOLS, ...AGENT_TOOLS.filter((tool) => tool.access === "write").map((tool) => tool.name)]);
const TOOL_TITLES: Record<string, string> = {
  get_live_seo_data: "Get live search and analytics data",
  get_full_seo_review: "Review a website's saved SEO data",
  get_site_data: "Read a page of saved site data",
  run_graded_report: "Run a live graded SEO report",
  list_websites: "List accessible websites",
  get_site_snapshot: "Get a website snapshot",
  get_keyword_opportunities: "Find keyword opportunities",
  get_saved_research_imports: "Read uploaded research reports",
  suggest_keyword_ideas: "Suggest keyword ideas",
  search_site_knowledge: "Search saved site knowledge",
  get_backlink_report: "Read a backlink report",
  discover_competitors: "Discover and save search competitors",
};
const OPEN_WORLD_TOOLS = new Set(["get_live_seo_data", "run_graded_report", "suggest_keyword_ideas", "discover_competitors", ...BILLABLE_TOOLS]);
const WRITING_TOOLS = new Set([...ALL_WRITE_TOOLS, ...MCP_WRITE_TOOLS]);
type SiteDoc = { domain: string; name?: string; organizationId?: unknown; ownerId?: string; lastAudit?: Record<string, unknown>; primaryKeywords?: unknown; [key: string]: unknown };

const CORE_TOOLS = [
  { name: "get_live_seo_data", description: "Fetch LIVE figures now from the website's connected Google Search Console (top searches, pages, countries, devices, daily trend, ranking opportunities), Google Analytics (channels, landing pages, sources, countries) and Bing Webmaster Tools. Each source reports ok, not_connected or failed.", inputSchema: { type: "object", properties: { domain: { type: "string" }, days: { type: "integer", enum: [7, 28, 90, 365] }, analyticsPropertyId: { type: "string", description: "Only when a previous answer asked you to choose." } }, required: ["domain"], additionalProperties: false } },
  { name: "get_full_seo_review", description: "START HERE. Lists everything saved for a website: what is available, what is missing, how old it is, and the first rows of each area (audits, issues, tasks, pages, Search Console, Analytics, PageSpeed, health history, GEO readiness, AI answers, backlinks, uploaded research, competitors).", inputSchema: { type: "object", properties: { domain: { type: "string", description: "A domain returned by list_websites." } }, required: ["domain"], additionalProperties: false } },
  { name: "get_site_data", description: "Read all rows of one data area, one page at a time. Keep requesting the next page while hasMore is true.", inputSchema: { type: "object", properties: { domain: { type: "string" }, area: { type: "string", enum: AREA_IDS }, page: { type: "integer", minimum: 1 } }, required: ["domain", "area"], additionalProperties: false } },
  { name: "run_graded_report", description: "Check up to 10 live pages of the website now and return grades, problems, how to fix them and social profile links. Nothing is saved.", inputSchema: { type: "object", properties: { domain: { type: "string" }, pages: { type: "integer", minimum: 1, maximum: 10 } }, required: ["domain"], additionalProperties: false } },
  { name: "list_websites", description: "List websites this account can read. The list reflects current workspace membership and permissions.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "get_site_snapshot", description: "Read the latest saved audit summary, Search Console query data, and crawled page examples for one accessible website.", inputSchema: { type: "object", properties: { domain: { type: "string", description: "A domain returned by list_websites." } }, required: ["domain"], additionalProperties: false } },
  { name: "get_keyword_opportunities", description: "Read evidence-based keyword quick wins and content gaps from the website's saved Search Console and crawl data. Does not invent search volume.", inputSchema: { type: "object", properties: { domain: { type: "string", description: "A domain returned by list_websites." } }, required: ["domain"], additionalProperties: false } },
  { name: "get_saved_research_imports", description: "Read uploaded keyword, ranking, backlink, local-grid and domain-trend reports saved for this website. Returns the newest reports and a bounded number of rows.", inputSchema: { type: "object", properties: { domain: { type: "string" }, kind: { type: "string", enum: ["import_keywords", "import_positions", "import_backlinks", "import_maps", "import_overview"] }, limit: { type: "integer", minimum: 1, maximum: 500 } }, required: ["domain"], additionalProperties: false } },
  { name: "suggest_keyword_ideas", description: "Get Google Autocomplete keyword suggestions for saved or supplied seed keywords, with Search Console metrics when connected. Autocomplete does not provide search volume.", inputSchema: { type: "object", properties: { domain: { type: "string" }, keywords: { type: "array", items: { type: "string", maxLength: 120 }, maxItems: 10 } }, required: ["domain"], additionalProperties: false } },
  { name: "search_site_knowledge", description: "Search the website's saved AI knowledge base for a question or topic. Returns only relevant saved content for the requested website.", inputSchema: { type: "object", properties: { domain: { type: "string" }, query: { type: "string", minLength: 3, maxLength: 500 } }, required: ["domain", "query"], additionalProperties: false } },
  { name: "get_backlink_report", description: "Read saved backlink checks and uploaded backlink exports for one website. This reports stored data only; it does not claim a complete live backlink index.", inputSchema: { type: "object", properties: { domain: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 100 } }, required: ["domain"], additionalProperties: false } },
  { name: "discover_competitors", description: "Search live Google results for topics saved on the website and return competing domains with evidence links. Saves a dated report. Requires confirmed=true before searching or saving. Search evidence is a snapshot, not a complete market index.", inputSchema: { type: "object", properties: { domain: { type: "string", description: "A domain returned by list_websites." }, countryCode: { type: "string", description: "Two-letter market code; defaults to the website's saved market." }, languageCode: { type: "string", description: "Language code; defaults to the website's saved language." }, confirmed: { type: "boolean", description: "Set true only after the user explicitly approves this search and report save." } }, required: ["domain"], additionalProperties: false } },
];

export const TOOLS = [...CORE_TOOLS, ...CATALOG_TOOLS, ...AGENT_TOOLS.map(({ name, title, description, inputSchema }) => ({ name, title, description, inputSchema }))].map((tool) => ({
  ...tool,
  title: (tool as { title?: string }).title || TOOL_TITLES[tool.name],
  annotations: {
    title: (tool as { title?: string }).title || TOOL_TITLES[tool.name],
    readOnlyHint: !WRITING_TOOLS.has(tool.name),
    destructiveHint: false,
    openWorldHint: OPEN_WORLD_TOOLS.has(tool.name),
  },
}));

export function cleanDomain(value: unknown) {
  if (typeof value !== "string" || value.length > 253) return "";
  const domain = value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/, 1)[0].replace(/\.$/, "");
  return /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(domain) && domain.includes(".") && !domain.includes("..") ? domain : "";
}
async function listWebsites(db: Db, userId: string) {
  await ensurePersonalOrganization(db, userId);
  const memberships = await getOrganizationMemberships(db, userId);
  const ids = memberships.map((item) => item.organizationId);
  const rows = await db.collection<SiteDoc>("websites").find({ $or: [...(ids.length ? [{ organizationId: { $in: ids } }] : []), { ownerId: userId, organizationId: { $exists: false } }] })
    .project({ domain: 1, name: 1, verifiedAt: 1, organizationId: 1, ownerId: 1, lastAudit: 1, primaryKeywords: 1, _id: 0 }).limit(100).toArray();
  return rows.flatMap((site) => {
    const membership = memberships.find((item) => String(item.organizationId) === String(site.organizationId));
    const role = site.organizationId ? membership?.role : site.ownerId === userId ? "owner" : undefined;
    return hasOrganizationPermission(role, "websites.read") ? [{ domain: site.domain, name: site.name || site.domain, verified: Boolean(site.verifiedAt) }] : [];
  });
}

export async function runTool(db: Db, userId: string, scopes: string[], name: string, args: Record<string, unknown>, ctx?: { origin?: string }) {
  if (RESEARCH_TOOLS.has(name) && !scopes.includes("seo:research")) throw new Error("This AI client was not approved for SEO research. Reconnect and grant the research scope.");
  if (MCP_WRITE_TOOLS.has(name) && !scopes.includes("seo:write")) throw new Error("This AI client does not have the SEO write scope. Reconnect and approve SEO Studio write access.");
  if (AGENT_TOOL_NAMES.has(name)) return runAgentTool({ db, userId, scopes, origin: ctx?.origin }, name, args);
  if (CATALOG_TOOL_NAMES.has(name)) return runCatalogTool(db, userId, scopes, name, args);
  if (name === "discover_competitors" && args.confirmed !== true) return confirmationResult(name, args);
  if (name === "list_websites") return { websites: await listWebsites(db, userId) };
  const domain = cleanDomain(args.domain);
  if (!domain) throw new Error("Pass a valid domain returned by list_websites.");
  const { website } = await findAccessibleWebsite(db, userId, domain, "reports.read");
  if (!website) throw new Error("Website not found or this account does not have report access.");
  const site = website as unknown as SiteDoc;
  const scope = { organizationId: site.organizationId, websiteDomain: domain };

  if (name === "get_site_snapshot") {
    const [report, analytics, pages, cmsPosts, backlinks, backlinkImportReports, audits] = await Promise.all([
      db.collection("google_search_console_reports").findOne({ ...scope, dimension: "query" }, { sort: { generatedAt: -1 }, projection: { rows: 1, generatedAt: 1, startDate: 1, endDate: 1, property: 1 } }),
      db.collection("google_analytics_reports").findOne(scope, { sort: { generatedAt: -1 }, projection: { propertyId: 1, report: 1, generatedAt: 1 } }),
      db.collection("seo_pages").find(scope, { projection: { url: 1, title: 1, headings: 1, crawledAt: 1, _id: 0 } }).sort({ crawledAt: -1 }).limit(30).toArray(),
      db.collection("wordpress_content").find({ ...scope, status: "publish" }, { projection: { title: 1, url: 1, postType: 1, meta: 1, syncedAt: 1, _id: 0 } }).sort({ syncedAt: -1 }).limit(30).toArray(),
      db.collection("seo_backlinks").countDocuments(scope),
      db.collection("seo_research_reports").countDocuments({ ...scope, kind: "import_backlinks" }),
      db.collection("seo_audits").findOne({ ...scope }, { sort: { startedAt: -1 }, projection: { score: 1, status: 1, pageCount: 1, issueCounts: 1, startedAt: 1, completedAt: 1, _id: 0 } }),
    ]);
    const queryRows = Array.isArray(report?.rows) ? report.rows.slice(0, 30).map((row) => ({ keyword: Array.isArray(row.keys) ? row.keys[0] : "", clicks: Number(row.clicks) || 0, impressions: Number(row.impressions) || 0, position: Number(row.position) || 0 })) : [];
    const analyticsReport = analytics?.report && typeof analytics.report === "object" ? analytics.report as Record<string, unknown> : null;
    return {
      domain, name: site.name || domain,
      audit: audits || site.lastAudit || null,
      searchConsole: report ? { source: "Google Search Console", generatedAt: report.generatedAt, period: { start: report.startDate, end: report.endDate }, keywords: queryRows } : { connectedDataAvailable: false, note: "No saved Search Console query report was found." },
      analytics: analyticsReport ? { source: "Google Analytics", generatedAt: analytics?.generatedAt, propertyId: analytics?.propertyId, dateRange: analyticsReport.dateRange, organicSummary: analyticsReport.organicSummary, comparison: analyticsReport.comparison, landingPages: Array.isArray(analyticsReport.landingPages) ? analyticsReport.landingPages.slice(0, 20) : [] } : { connectedDataAvailable: false, note: "No saved Google Analytics report was found." },
      crawledPages: pages.map((page) => ({ url: page.url, title: page.title, h1: Array.isArray(page.headings) ? (page.headings.find((heading) => heading.level === 1)?.text || "") : "", crawledAt: page.crawledAt })),
      publishedWordPressContent: cmsPosts,
      backlinks: { savedCheckCount: backlinks, importedReportCount: backlinkImportReports, source: "Saved checks and user-uploaded backlink exports" },
      dataNote: "Only data currently saved for this website is included. Connected provider credentials are never exposed.",
    };
  }

  if (name === "get_keyword_opportunities") {
    const loaded = await loadKeywordStrategy(db, site);
    if (!loaded) return { domain, available: false, note: "Connect Search Console and run a query report to generate keyword opportunities from real impressions and positions." };
    return { domain, source: "Google Search Console plus saved crawl pages", generatedAt: loaded.generatedAt, totals: loaded.strategy.totals, quickWins: loaded.strategy.quickWins, contentGaps: loaded.strategy.contentGaps, note: "Search volumes and difficulty are not inferred from Search Console." };
  }

  if (name === "get_live_seo_data") {
    // Each call costs requests at Google and Bing, so it is limited per website.
    const limit = await consumeRateLimit(db, "mcp-live", `${String(site.organizationId)}:${domain}`, 30, 60 * 60_000);
    if (!limit.allowed) throw new Error(`Live data limit reached. Try again in ${limit.retryAfterSeconds} seconds, or use get_full_seo_review for saved reports.`);
    return liveData(db, site, { days: Number(args.days) || 28, analyticsPropertyId: typeof args.analyticsPropertyId === "string" ? args.analyticsPropertyId : "" });
  }
  if (name === "get_full_seo_review") return fullReview(db, site);
  if (name === "get_site_data") return areaPage(db, site, String(args.area || ""), Number(args.page) || 1);

  if (name === "run_graded_report") {
    const { website: researchSite } = await findAccessibleWebsite(db, userId, domain, "research.run");
    if (!researchSite) throw new Error("This account does not have permission to run research for that website.");
    const limit = await consumeRateLimit(db, "website-grade", userId, 15, 10 * 60_000);
    if (!limit.allowed) throw new Error(`Report limit reached. Try again in ${limit.retryAfterSeconds} seconds.`);
    const report = await gradeSite(`https://${domain}`, Math.min(10, Math.max(1, Number(args.pages) || 5)));
    return { domain, checkedAt: report.checkedAt, pagesChecked: report.pages.length, pagesFound: report.discovered, grade: report.grade, score: report.score, categories: report.categories, social: report.social, brokenPages: report.broken, issues: report.issues.map((issue) => ({ name: issue.name, category: issue.category, impact: issue.impact, why: issue.why, fix: issue.fix, affected: issue.failures.length, examples: issue.failures.slice(0, 5) })), note: "Based on the HTML and server replies of the pages checked." };
  }

  if (name === "get_saved_research_imports") {
    const kinds = ["import_keywords", "import_positions", "import_backlinks", "import_maps", "import_overview"];
    const kind = typeof args.kind === "string" && kinds.includes(args.kind) ? args.kind : undefined;
    const limit = Number.isSafeInteger(args.limit) ? Math.min(500, Math.max(1, Number(args.limit))) : 100;
    const reports = await db.collection("seo_research_reports").find({ ...scope, kind: kind || { $in: kinds } }, { projection: { kind: 1, targetDomain: 1, provider: 1, countryCode: 1, device: 1, observedDate: 1, fetchedAt: 1, rowCount: 1, result: 1, _id: 0 } }).sort({ fetchedAt: -1 }).limit(10).toArray();
    let remaining = limit;
    const imports = reports.flatMap((report) => {
      const rows = Array.isArray(report.result) ? report.result.slice(0, remaining) : [];
      remaining = Math.max(0, remaining - rows.length);
      return rows.length ? [{ kind: report.kind, targetDomain: report.targetDomain, provider: report.provider, countryCode: report.countryCode, device: report.device, observedDate: report.observedDate, fetchedAt: report.fetchedAt, totalRows: report.rowCount, rows }] : [];
    });
    return { domain, reportCount: reports.length, returnedRows: limit - remaining, imports, note: "Rows are user-uploaded exports and reflect their stated provider and observation date; they are not independently verified." };
  }

  if (name === "suggest_keyword_ideas") {
    const { website: researchSite } = await findAccessibleWebsite(db, userId, domain, "research.run");
    if (!researchSite) throw new Error("This account does not have permission to run research for that website.");
    const requested = Array.isArray(args.keywords) ? args.keywords.filter((item): item is string => typeof item === "string") : [];
    const configured = Array.isArray(site.primaryKeywords) ? site.primaryKeywords.filter((item): item is string => typeof item === "string") : [];
    const seeds = [...new Set((requested.length ? requested : configured).map((item) => item.trim()).filter((item) => item.length >= 3 && item.length <= 120))].slice(0, 10);
    if (!seeds.length) throw new Error("Add primary keywords in website settings or pass one to ten seed keywords.");
    const limit = await consumeRateLimit(db, "seo-research", `${String(site.organizationId)}:${domain}`, 20, 60 * 60_000);
    if (!limit.allowed) throw new Error(`Research limit reached. Try again in ${limit.retryAfterSeconds} seconds.`);
    const savedCountry = String(site.rankTrackingCountryCode || "IN").toUpperCase();
    const countryCode = /^[A-Z]{2}$/.test(savedCountry) ? savedCountry : "IN";
    const savedLanguage = String(site.rankTrackingLanguageCode || "en").toLowerCase();
    const languageCode = /^[a-z]{2,3}$/.test(savedLanguage) ? savedLanguage : "en";
    const found = await freeKeywordIdeas(db, site.organizationId, domain, seeds, languageCode, countryCode);
    return { domain, provider: "Google Autocomplete + Search Console", countryCode, languageCode, searchConsoleConnected: found.searchConsoleConnected, items: found.items, note: "Autocomplete suggestions are not search-volume estimates. Search Console metrics are first-party observations for your website." };
  }

  if (name === "search_site_knowledge") {
    if (typeof args.query !== "string" || args.query.trim().length < 3 || args.query.length > 500) throw new Error("query must contain 3 to 500 characters.");
    const context = await retrieveContext(db, userId, domain, args.query.trim(), 10_000);
    return { domain, query: args.query.trim(), found: Boolean(context), context: context || "No matching ingested site content was found for this question." };
  }

  if (name === "get_backlink_report") {
    const limit = Number.isSafeInteger(args.limit) ? Math.min(100, Math.max(1, Number(args.limit))) : 50;
    const [links, reports] = await Promise.all([
      db.collection("seo_backlinks").find(scope, { projection: { _id: 0, organizationId: 0, websiteDomain: 0, ownerId: 0 } }).sort({ checkedAt: -1 }).limit(limit).toArray(),
      db.collection("seo_research_reports").find({ ...scope, kind: "import_backlinks" }, { projection: { targetDomain: 1, provider: 1, observedDate: 1, fetchedAt: 1, rowCount: 1, result: 1, _id: 0 } }).sort({ fetchedAt: -1 }).limit(5).toArray(),
    ]);
    let remaining = limit;
    const imports = reports.flatMap((report) => {
      const importedLinks = Array.isArray(report.result) ? report.result.slice(0, remaining) : [];
      remaining = Math.max(0, remaining - importedLinks.length);
      return importedLinks.length ? [{ targetDomain: report.targetDomain, provider: report.provider, observedDate: report.observedDate, fetchedAt: report.fetchedAt, totalRows: report.rowCount, links: importedLinks }] : [];
    });
    const importedLinkCount = imports.reduce((count, report) => count + report.links.length, 0);
    return { domain, count: links.length + importedLinkCount, source: "Saved checks and user-uploaded backlink exports", completeIndex: false, checkedLinks: links, importedLinks: imports };
  }

  if (name === "discover_competitors") {
    const { website: researchSite } = await findAccessibleWebsite(db, userId, domain, "research.run");
    if (!researchSite) throw new Error("This account does not have permission to run research for that website.");
    const savedCountry = String(site.rankTrackingCountryCode || "IN").toUpperCase();
    const countryCode = typeof args.countryCode === "string" && /^[a-z]{2}$/i.test(args.countryCode) ? args.countryCode.toUpperCase() : /^[A-Z]{2}$/.test(savedCountry) ? savedCountry : "IN";
    const savedLanguage = String(site.rankTrackingLanguageCode || "en").toLowerCase();
    const languageCode = typeof args.languageCode === "string" && /^[a-z]{2,3}$/i.test(args.languageCode) ? args.languageCode.toLowerCase() : /^[a-z]{2,3}$/.test(savedLanguage) ? savedLanguage : "en";
    const limit = await consumeRateLimit(db, "seo-research", `${String(site.organizationId)}:${domain}`, 20, 60 * 60_000);
    if (!limit.allowed) throw new Error(`Research limit reached. Try again in ${limit.retryAfterSeconds} seconds.`);
    const found = await discoverCompetitors(db, researchSite, countryCode, languageCode);
    const fetchedAt = new Date();
    await db.collection("seo_research_reports").insertOne({ ownerId: userId, userId, createdBy: userId, organizationId: site.organizationId, websiteDomain: domain, kind: "competitors", query: found.seeds.join(", "), countryCode, languageCode, provider: found.provider, source: "mcp", fetchedAt, result: found.items });
    await db.collection("audit_logs").insertOne({ ownerId: userId, organizationId: site.organizationId, websiteDomain: domain, actorId: userId, action: "seo.research.requested", kind: "competitors", query: found.seeds.join(", "), countryCode, languageCode, provider: found.provider, createdAt: fetchedAt });
    return { domain, market: countryCode, language: languageCode, provider: found.provider, seedTopics: found.seeds, competitors: found.items, fetchedAt, note: "Live search results are a dated snapshot. Validate commercial overlap before treating a domain as a direct competitor." };
  }

  throw new Error("Unknown tool.");
}
