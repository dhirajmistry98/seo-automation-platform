/** Chooses which tools and skills to send with each model request, keeping prompts small enough for Groq's token limits. */
type Def = { name: string; description: string; inputSchema: unknown };

/** Always offered: reading saved data, skills, and the change workflow. */
export const CORE_AGENT_TOOLS = ["list_websites", "get_full_seo_review", "get_site_data", "get_seo_recommendations", "get_audit_issues", "get_seo_skill", "list_seo_skills", "propose_change", "list_change_proposals", "verify_change", "get_wordpress_status", "get_resolution_status", "propose_changes", "list_wordpress_content"];

const TOPICS: [RegExp, string[]][] = [
  [/search console|gsc|impression|click|query|queries|rank|position|keyword|quick win/i, ["get_search_console_performance", "get_search_opportunities", "get_keyword_opportunities", "list_saved_keywords", "get_rank_tracker", "suggest_keyword_ideas", "save_keywords", "research_keywords", "get_keyword_metrics"]],
  [/analytics|traffic|sessions|conversion|landing page|ga4/i, ["get_google_analytics_overview", "get_google_analytics_pages", "get_google_analytics_landing_pages", "get_google_analytics_sources", "get_google_analytics_conversions", "get_live_seo_data"]],
  [/index|crawl|sitemap|robots|canonical|inspect/i, ["inspect_urls", "get_audit_pages", "get_audit_status", "run_site_audit"]],
  [/audit|crawl|scan/i, ["get_audit_pages", "get_audit_status", "run_site_audit"]],
  [/backlink|link building|referring|off-page|authority/i, ["get_backlink_report", "get_backlinks_overview", "get_backlinks_profile"]],
  [/competitor|serp|rival/i, ["discover_competitors", "find_serp_competitors", "get_serp_results", "get_ranked_keywords", "get_domain_overview", "get_project_context"]],
  [/local|maps|business profile|gbp|google reviews|customer reviews|business reviews/i, ["get_business_profile", "get_business_reviews", "get_business_updates", "get_local_rank_grid", "search_local_businesses"]],
  [/speed|performance|core web|lcp|cls|responsive|accessib|browser|regression|javascript error|broken link|test/i, ["run_site_tests", "get_job_status"]],
  [/script|pdf|docx|excel|xlsx|spreadsheet|powerpoint|pptx|file|generate|report/i, ["run_skill_script", "get_job_status", "get_live_seo_data"]],
  [/pull request|github|code|source|implement|deploy|repo/i, ["get_change_proposal", "record_pull_request", "find_repo_files", "read_repo_file"]],
  [/ai visibility|geo|aeo|llmo|ai search|citation|chatgpt/i, ["get_live_seo_data", "search_site_knowledge", "run_graded_report"]],
  [/context|competitors saved|goals|audience/i, ["get_project_context", "update_project_context"]],
  [/content|rewrite|optimi|meta|title|description|heading|schema|markup|alt text|redirect/i, ["get_change_proposal", "search_site_knowledge", "get_audit_pages"]],
];

/** Fixing or resolving issues: the agent needs only the recommendations, the batch proposal tool and verification. */
export const FIX_AGENT_TOOLS = ["get_seo_recommendations", "propose_changes", "verify_change", "get_seo_skill"];
/** When the recommendations are already in the prompt, the model only needs to propose, verify and read a skill. */
export const FIX_PREFETCHED_TOOLS = ["propose_changes", "verify_change", "get_seo_skill"];
export const isFixIntent = (message: string) => /\b(fix|fixes|resolve|resolving|repair|solve|propose)\b/i.test(message) || /\b(open|my|all)\s+(seo\s+)?(issues|problems|errors)\b/i.test(message);

export const REPO_TOOLS = ["find_repo_files", "read_repo_file"];
export const WP_READ_TOOLS = ["list_wordpress_content", "read_wordpress_post"];

export function routeTools(message: string, defs: Def[], max = 22, options: { prefetched?: boolean; github?: boolean; wordpress?: boolean; guide?: boolean } = {}): Def[] {
  if (isFixIntent(message)) { const names = [...(options.prefetched ? FIX_PREFETCHED_TOOLS : FIX_AGENT_TOOLS), ...(options.github ? REPO_TOOLS : []), ...(options.wordpress ? WP_READ_TOOLS : [])]; return defs.filter((def) => names.includes(def.name) && !(options.guide && def.name === "propose_changes")); }
  const wanted = new Set(CORE_AGENT_TOOLS);
  for (const [pattern, names] of TOPICS) if (pattern.test(message)) names.forEach((name) => wanted.add(name));
  const chosen = defs.filter((def) => wanted.has(def.name));
  return chosen.slice(0, max);
}

/** The first sentence, so each tool costs the model few tokens. */
export const brief = (text: string, max = 170) => {
  const first = text.split(/(?<=[.!?])\s/)[0] ?? text;
  return (first.length > max ? `${first.slice(0, max - 1)}…` : first);
};

/** Drops long property descriptions that the property name and type already explain. */
export function slimSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(slimSchema);
  if (!schema || typeof schema !== "object") return schema;
  return Object.fromEntries(Object.entries(schema as Record<string, unknown>).flatMap(([key, value]) => key === "description" && typeof value === "string" ? (value.length > 90 ? [[key, brief(value, 90)]] : [[key, value]]) : [[key, slimSchema(value)]]));
}
