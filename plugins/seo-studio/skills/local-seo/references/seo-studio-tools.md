# SEO Studio MCP app tools

Connect the SEO Studio app and discover schemas before calling tools. Start with `list_websites` (or `list_projects`), then use tools only for a site the signed-in account can access. The server checks workspace membership and site ownership on every project call.

## Account and project context

- `whoami`, `list_projects`, `list_websites`, `get_project_context`, `update_project_context`

## Google Search Console

- `get_search_console_performance`, `get_search_opportunities`, `inspect_urls`

## Google Analytics

- `get_google_analytics_overview`, `get_google_analytics_traffic`, `get_google_analytics_pages`, `get_google_analytics_sources`, `get_google_analytics_events`, `get_google_analytics_conversions`, `get_google_analytics_realtime`, `get_google_analytics_demographics`, `get_google_analytics_devices`, `get_google_analytics_landing_pages`

## Site audits

- `get_audit_issues`, `get_audit_pages`, `get_audit_status`, `run_site_audit`, `run_graded_report`

## Keywords

- `list_saved_keywords`, `save_keywords`, `get_keyword_opportunities`, `suggest_keyword_ideas`, `research_keywords`, `get_keyword_metrics`

## Business Profile and local SEO

- `get_business_profile`, `get_business_reviews`, `get_business_updates`, `get_google_business_questions`, `get_local_rank_grid`, `search_local_businesses`

## Backlinks

- `get_backlinks_overview`, `get_backlinks_profile`, `get_backlink_report`

## Rank tracking

- `get_rank_tracker`, `create_rank_tracker`, `add_rank_tracking_keywords`, `remove_rank_tracking_keywords`, `run_rank_tracker`, `estimate_rank_tracker_cost`

## Competitor and domain research

- `discover_competitors`, `find_serp_competitors`, `get_domain_overview`, `get_domain_keyword_suggestions`, `get_ranked_keywords`, `get_serp_results`, `get_local_serp_results`

## Existing SEO Studio app tools

- `get_full_seo_review`, `get_live_seo_data`, `get_saved_research_imports`, `get_site_data`, `get_site_snapshot`, `search_site_knowledge`

## AI agent, skills and implementation tools

- `list_seo_skills`, `get_seo_skill`, `run_skill_script`, `get_job_status`, `get_seo_recommendations`, `get_resolution_status`, `get_wordpress_status`, `list_wordpress_content`, `read_wordpress_post`, `find_repo_files`, `read_repo_file`, `propose_change`, `propose_changes`, `list_change_proposals`, `get_change_proposal`, `record_pull_request`, `verify_change`, `run_site_tests`

Recommend with `get_seo_recommendations`, record changes with `propose_change` (the user approves in SEO Studio), then `verify_change`.

## Approval and evidence

Before any project write or paid provider call, explain the action and any estimate to the user and get their approval. Only then call the tool again with `confirmed: true`. A confirmation response means no write or provider request happened yet. Never set `confirmed: true` on the user's behalf. Read tools report only saved or connected sources and may return `available: false`; do not invent missing data. DataForSEO sandbox responses are sample data, not real market metrics. Search Console positions are averages, not location-specific live rankings. Distinguish saved/uploaded evidence from live provider results and include observation dates.
