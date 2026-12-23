import type { Db } from "mongodb";

const globalForIndexes = globalThis as typeof globalThis & { seoIndexesPromise?: Promise<void> };

export function ensureSeoIndexes(db: Db) {
  if (!globalForIndexes.seoIndexesPromise) {
    globalForIndexes.seoIndexesPromise = Promise.all([
      db.collection("websites").createIndex({ ownerId: 1, domain: 1 }, { unique: true, name: "owner_domain_unique" }),
      db.collection("websites").createIndex({ snippetKey: 1 }, { unique: true, partialFilterExpression: { snippetKey: { $type: "string" } }, name: "snippet_key_unique" }),
      db.collection("seo_snippet_overrides").createIndex({ organizationId: 1, websiteDomain: 1, pathKey: 1 }, { unique: true, name: "snippet_override_page_unique" }),
      db.collection("websites").createIndex({ pluginTokenHash: 1 }, { unique: true, partialFilterExpression: { pluginTokenHash: { $type: "string" } }, name: "plugin_token_hash_unique" }),
      db.collection("websites").createIndex({ active: 1, verifiedAt: 1, rankTrackingFrequency: 1, nextScheduledRankTrackingAt: 1 }, { name: "rank_tracking_due" }),
      db.collection("websites").createIndex({ active: 1, verifiedAt: 1, pageSpeedFrequency: 1, nextScheduledPageSpeedAt: 1 }, { name: "pagespeed_due" }),
      db.collection("seo_audits").createIndex({ auditId: 1 }, { unique: true, name: "audit_id_unique" }),
      db.collection("seo_audits").createIndex({ ownerId: 1, websiteDomain: 1, startedAt: -1 }, { name: "site_audit_history" }),
      db.collection("seo_crawl_jobs").createIndex({ status: 1, nextAttemptAt: 1, createdAt: 1 }, { name: "crawl_queue_due" }),
      db.collection("seo_crawl_jobs").createIndex({ status: 1, leaseUntil: 1 }, { name: "crawl_queue_lease" }),
      db.collection("seo_crawl_jobs").createIndex({ ownerId: 1, websiteDomain: 1, createdAt: -1 }, { name: "site_crawl_history" }),
      db.collection("seo_crawl_job_events").createIndex({ jobId: 1, createdAt: -1 }, { name: "crawl_job_event_history" }),
      db.collection("seo_pages").createIndex({ ownerId: 1, websiteDomain: 1, auditId: 1, url: 1 }, { unique: true, name: "audit_page_unique" }),
      db.collection("seo_issues").createIndex({ ownerId: 1, websiteDomain: 1, status: 1, severity: 1 }, { name: "site_issue_queue" }),
      db.collection("seo_issues").createIndex({ ownerId: 1, websiteDomain: 1, pageUrl: 1, ruleId: 1 }, { name: "page_rule_identity" }),
      db.collection("seo_issue_history").createIndex({ ownerId: 1, websiteDomain: 1, issueId: 1, detectedAt: -1 }, { name: "issue_detection_history" }),
      db.collection("seo_issue_history").createIndex({ auditId: 1, issueId: 1, action: 1 }, { unique: true, partialFilterExpression: { auditId: { $type: "string" } }, name: "audit_issue_event_unique" }),
      db.collection("seo_tasks").createIndex({ ownerId: 1, sourceIssueId: 1 }, { unique: true, partialFilterExpression: { sourceIssueId: { $type: "string" } }, name: "issue_task_unique" }),
      db.collection("seo_tasks").createIndex({ ownerId: 1, websiteDomain: 1, status: 1, createdAt: -1 }, { name: "site_task_queue" }),
      db.collection("seo_task_history").createIndex({ ownerId: 1, websiteDomain: 1, taskId: 1, changedAt: -1 }, { name: "task_change_history" }),
      db.collection("seo_scores").createIndex({ ownerId: 1, websiteDomain: 1, scoredAt: -1 }, { name: "site_score_history" }),
      db.collection("seo_authority_scores").createIndex({ organizationId: 1, websiteDomain: 1, calculatedAt: -1 }, { name: "site_authority_history" }),
      db.collection("seo_visibility_reports").createIndex({ organizationId: 1, websiteDomain: 1, calculatedAt: -1 }, { name: "site_visibility_history" }),
      db.collection("seo_research_reports").createIndex({ organizationId: 1, websiteDomain: 1, fetchedAt: -1 }, { name: "site_research_history" }),
      db.collection("seo_search_insights_reports").createIndex({ organizationId: 1, websiteDomain: 1, filterKey: 1 }, { unique: true, name: "site_search_insights_snapshot" }),
      db.collection("seo_search_history").createIndex({ organizationId: 1, websiteDomain: 1, date: 1 }, { unique: true, name: "site_search_history_day" }),
      db.collection("seo_search_breakdowns").createIndex({ organizationId: 1, websiteDomain: 1 }, { unique: true, name: "site_search_breakdowns" }),
      db.collection("seo_page_vitals").createIndex({ organizationId: 1, websiteDomain: 1, formFactor: 1 }, { unique: true, name: "site_page_vitals" }),
      db.collection("websites").createIndex({ searchHistorySyncedAt: 1 }, { name: "search_history_due", partialFilterExpression: { searchHistorySyncedAt: { $exists: true } } }),
      db.collection("seo_field_data_reports").createIndex({ organizationId: 1, websiteDomain: 1, formFactor: 1 }, { unique: true, name: "site_field_data_snapshot" }),
      db.collection("seo_bing_performance_reports").createIndex({ organizationId: 1, websiteDomain: 1 }, { unique: true, name: "site_bing_performance_snapshot" }),
      db.collection("seo_research_reports").createIndex({ organizationId: 1, websiteDomain: 1, fingerprint: 1 }, { unique: true, partialFilterExpression: { fingerprint: { $type: "string" } }, name: "research_import_unique" }),
      db.collection("seo_client_reports").createIndex({ organizationId: 1, websiteDomain: 1, createdAt: -1 }, { name: "client_report_history" }),
      db.collection("seo_client_reports").createIndex({ scheduleKey: 1 }, { unique: true, partialFilterExpression: { scheduleKey: { $type: "string" } }, name: "client_report_schedule_unique" }),
      db.collection("seo_client_reports").createIndex({ shareHash: 1 }, { unique: true, partialFilterExpression: { shareHash: { $type: "string" } }, name: "client_report_share_unique" }),
      db.collection("notifications").createIndex({ eventKey: 1 }, { unique: true, partialFilterExpression: { eventKey: { $type: "string" } }, name: "seo_notification_event_unique" }),
      db.collection("websites").createIndex({ nextClientReportAt: 1, clientReportLeaseUntil: 1 }, { name: "client_reports_due" }),
      db.collection("websites").createIndex({ nextClientAlertAt: 1, clientReportLeaseUntil: 1 }, { name: "client_alerts_due" }),
      db.collection("seo_backlinks").createIndex({ organizationId: 1, websiteDomain: 1, sourceUrl: 1 }, { unique: true, name: "site_backlink_unique" }),
      db.collection("pagespeed_results").createIndex({ ownerId: 1, websiteDomain: 1, retrievedAt: -1 }, { name: "pagespeed_history" }),
      db.collection("technical_tool_reports").createIndex({ organizationId: 1, websiteDomain: 1, tool: 1 }, { unique: true, name: "technical_tool_site_latest" }),
      db.collection("integration_status").createIndex({ ownerId: 1, websiteDomain: 1, provider: 1 }, { unique: true, name: "site_provider_unique" }),
      db.collection("wordpress_content").createIndex({ ownerId: 1, websiteDomain: 1, wordpressPostId: 1 }, { unique: true, name: "wordpress_post_unique" }),
      db.collection("wordpress_sync_history").createIndex({ ownerId: 1, websiteDomain: 1, syncedAt: -1 }, { name: "wordpress_sync_history" }),
      db.collection("seo_keyword_lists").createIndex({ organizationId: 1, websiteDomain: 1, keywordKey: 1 }, { unique: true, name: "site_keyword_unique" }),
      db.collection("seo_keyword_metrics").createIndex({ mode: 1, countryCode: 1, languageCode: 1, keyword: 1 }, { unique: true, name: "keyword_metrics_unique" }),
      db.collection("seo_keyword_metrics").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "keyword_metrics_expiry" }),
      db.collection("seo_local_listings").createIndex({ organizationId: 1, websiteDomain: 1, url: 1 }, { unique: true, name: "local_listing_unique" }),
      db.collection("seo_bing_connections").createIndex({ organizationId: 1, websiteDomain: 1 }, { unique: true, name: "site_bing_unique" }),
      db.collection("audit_logs").createIndex({ ownerId: 1, websiteDomain: 1, createdAt: -1 }, { name: "site_audit_trail" }),
    ]).then(() => undefined).catch((error) => {
      globalForIndexes.seoIndexesPromise = undefined;
      throw error;
    });
  }
  return globalForIndexes.seoIndexesPromise;
}
