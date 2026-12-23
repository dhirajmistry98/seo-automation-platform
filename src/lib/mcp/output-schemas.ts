/**
 * Output schemas for MCP tools. Every tool answers with a JSON object; the schema names the fields a client
 * can rely on. No field is required, because a tool can instead ask for confirmation or report that a
 * source is not connected, and extra fields are allowed.
 */
type Kind = "string" | "number" | "boolean" | "object" | "array" | "any";

const field = (kind: Kind) => (kind === "any" ? {} : { type: [kind, "null"] });

const COMMON: Record<string, Kind> = { domain: "string", note: "string", available: "boolean", confirmationRequired: "boolean", tool: "string", estimatedCostUsd: "number", currency: "string" };
const PAID: Record<string, Kind> = { targetDomain: "string", provider: "string", mode: "string", actualCostUsd: "number", fetchedAt: "string" };
const LIVE_GA: Record<string, Kind> = { source: "string", view: "string", propertyId: "string", propertyName: "string", period: "object", previousPeriod: "object", previousTotals: "object", organicOnly: "boolean", reports: "object" };
const TRACKER_EDIT: Record<string, Kind> = { updated: "boolean", keywords: "array", trackedKeywordCount: "number", frequency: "string", nextRunAt: "string" };

const FIELDS: Record<string, Record<string, Kind>> = {
  get_live_seo_data: { days: "number", fetchedAt: "string", searchConsole: "object", analytics: "object", bing: "object" },
  get_full_seo_review: { website: "object", howToUse: "string", available: "any", missing: "array", couldNotRead: "array", areas: "array" },
  get_site_data: { area: "string", label: "string", page: "number", total: "number", newest: "any", hasMore: "boolean", rows: "array", howToGet: "string" },
  run_graded_report: { checkedAt: "string", pagesChecked: "number", pagesFound: "number", grade: "string", score: "number", categories: "any", social: "any", brokenPages: "any", issues: "array" },
  list_websites: { websites: "array" },
  get_site_snapshot: { name: "string", audit: "object", searchConsole: "object", analytics: "object", crawledPages: "array", publishedWordPressContent: "array", backlinks: "object", dataNote: "string" },
  get_keyword_opportunities: { source: "string", generatedAt: "string", totals: "object", quickWins: "array", contentGaps: "array" },
  get_saved_research_imports: { reportCount: "number", returnedRows: "number", imports: "array" },
  suggest_keyword_ideas: { provider: "string", countryCode: "string", languageCode: "string", searchConsoleConnected: "boolean", items: "array" },
  search_site_knowledge: { query: "string", found: "boolean", context: "string" },
  get_backlink_report: { count: "number", source: "string", completeIndex: "boolean", checkedLinks: "array", importedLinks: "array" },
  discover_competitors: { market: "string", language: "string", provider: "string", seedTopics: "array", competitors: "array", fetchedAt: "string" },

  whoami: { userId: "string", scopes: "array", authenticated: "boolean" },
  list_projects: { projects: "array" },
  get_project_context: { name: "string", context: "object", market: "string", language: "string", primaryKeywords: "array", competitors: "array", updatedAt: "string" },
  update_project_context: { updated: "boolean", fields: "array", updatedAt: "string" },
  get_search_console_performance: { source: "string", property: "string", period: "object", previousPeriod: "object", dimensions: "array", filters: "array", totals: "object", previousTotals: "object", rowCount: "number", rows: "array" },
  get_search_opportunities: { source: "string", property: "string", period: "object", queriesReviewed: "number", topThree: "array", closeToTheTop: "array", seenButRarelyClicked: "array", sharedSearches: "array" },
  inspect_urls: { source: "string", property: "string", inspected: "number", results: "array" },
  get_google_analytics_realtime: { source: "string", propertyId: "string", propertyName: "string", window: "string", fetchedAt: "string", reports: "object" },
  get_audit_issues: { totalOpen: "number", returned: "number", issues: "array" },
  get_audit_pages: { auditId: "string", auditStatus: "string", startedAt: "string", completedAt: "string", count: "number", pages: "array" },
  get_audit_status: { job: "object", audit: "object" },
  run_site_audit: { jobId: "string", auditId: "string", status: "any", progress: "object", error: "string" },
  list_saved_keywords: { count: "number", keywords: "array" },
  save_keywords: { saved: "number", keywords: "array" },
  get_business_profile: { locationName: "string", startDate: "any", endDate: "any", report: "object", generatedAt: "string", source: "string" },
  get_business_reviews: { report: "object", count: "number", reviews: "array" },
  get_business_updates: { source: "string", locationName: "string", count: "number", posts: "array", fetchedAt: "string" },
  get_google_business_questions: { questions: "array" },
  get_local_rank_grid: { checks: "array" },
  search_local_businesses: { provider: "string", fetchedAt: "string", count: "number", businesses: "array" },
  get_backlinks_overview: { ...PAID, summary: "object" },
  get_backlinks_profile: { ...PAID, backlinks: "object", referringDomains: "object" },
  get_rank_tracker: { configuration: "object", reports: "array" },
  create_rank_tracker: TRACKER_EDIT,
  add_rank_tracking_keywords: TRACKER_EDIT,
  remove_rank_tracking_keywords: TRACKER_EDIT,
  run_rank_tracker: { provider: "string", fetchedAt: "string", keywordCount: "number", results: "array" },
  estimate_rank_tracker_cost: { trackedKeywords: "number", frequency: "string", seoStudioFeeUsd: "number", provider: "string", providerFeeEstimateUsd: "number" },
  list_seo_skills: { skills: "array", note: "string" },
  get_seo_skill: { name: "string", description: "string", instructions: "string", files: "array", path: "string", content: "string" },
  run_skill_script: { jobId: "string", status: "string", note: "string" },
  get_job_status: { job: "object" },
  get_seo_recommendations: { totalOpenIssues: "number", groups: "number", recommendedMethod: "string", source: "string", recommendations: "array", available: "boolean", note: "string" },
  get_resolution_status: { openIssues: "number", wordpressConnected: "boolean", rules: "array", proposals: "object", lastRun: "object", note: "string" },
  get_wordpress_status: { pluginConnected: "boolean", canApplyChanges: "boolean", canApplyCodeChanges: "boolean", github: "object", recommendedMethod: "string", syncedPublishedPosts: "number" },
  list_wordpress_content: { total: "number", shown: "number", items: "array", note: "string" },
  read_wordpress_post: { postId: "number", url: "string", title: "string", lines: "string", startLine: "number", totalLines: "number" },
  find_repo_files: { repo: "string", branch: "string", pathMatches: "array", contentMatches: "array", note: "string" },
  read_repo_file: { path: "string", repo: "string", branch: "string", lines: "string", startLine: "number", totalLines: "number" },
  propose_change: { proposal: "object", approvalRequired: "boolean", reviewUrl: "string", note: "string" },
  propose_changes: { recorded: "number", failed: "number", results: "array", approvalRequired: "boolean", reviewUrl: "string", note: "string" },
  list_change_proposals: { proposals: "array" },
  get_change_proposal: { proposal: "object", mayImplement: "boolean" },
  record_pull_request: { recorded: "boolean", status: "string" },
  verify_change: { proposalId: "string", passed: "boolean", checks: "array", checkedAt: "string", status: "string", verification: "object", url: "string", facts: "object", issues: "array", ai: "object" },
  run_site_tests: { jobId: "string", status: "string", url: "string", suites: "array", baseline: "boolean", note: "string" },
  get_keyword_metrics: { ...PAID, limited: "boolean", metrics: "object" },
};

export function outputSchemaFor(name: string) {
  // The other Analytics views share one shape, and the other paid lookups return their rows under "data".
  const fields = FIELDS[name] ?? (name.startsWith("get_google_analytics_") ? LIVE_GA : { ...PAID, data: "any" as Kind });
  return { type: "object" as const, properties: Object.fromEntries(Object.entries({ ...COMMON, ...fields }).map(([key, kind]) => [key, field(kind)])), additionalProperties: true };
}
