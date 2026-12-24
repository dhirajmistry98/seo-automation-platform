/**
 * Collections holding data about one website (organizationId + websiteDomain) that website deletion, account
 * deletion and moving a website to another workspace must all cover. Add new ones here.
 */
export const EXTRA_SITE_COLLECTIONS = [
  "seo_keyword_lists", "seo_search_insights_reports", "seo_field_data_reports", "seo_local_listings",
  "seo_bing_connections", "seo_bing_performance_reports", "seo_crawl_jobs", "seo_crawl_job_events",
  "keyword_targets", "ai_answer_reports", "gemini_visibility_reports",
  "google_business_profile_review_reports", "google_business_profile_reviews", "google_business_profile_questions",
  "google_business_profile_directory_cache",
  "technical_tool_reports",
  "seo_search_history", "seo_search_breakdowns", "seo_page_vitals",
  "agent_change_proposals", "agent_jobs", "github_connections", "github_app_pending", "seo_snippet_overrides",
];
