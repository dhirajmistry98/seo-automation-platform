---
name: link-prospecting
description: Use when the user wants backlink opportunities, possible link prospects, or outreach drafts grounded in SEO Studio data.
---

# Link prospecting

## Goal

Find and qualify possible link prospects from the site's saved backlink and search evidence, then suggest a relevant outreach angle. A prospect is only a lead to research; it has not agreed to link.

## Research

1. Select an accessible site with `list_websites`, then call `get_backlink_report` and `get_full_seo_review`.
2. Read relevant `backlinks`, `research_imports`, `competitors`, and `search_queries` areas with `get_site_data` when the summary reports more rows. Use `discover_competitors` only when the user asks for a fresh public Google comparison; it saves a dated report.
3. Record the source, observation date, referring domain, source URL, target URL, and anchor only when those fields are returned. Separate existing referrers from new prospects and competitor evidence.
4. Use a contact path only when a public URL or saved site knowledge actually provides one. Never invent contact names, email addresses, or a relationship with the prospect.

## Deliver

Return a short table with prospect, evidence, relevance, contact path (if known), and suggested next step. Draft outreach only when asked, base it on a specific page or evidence item, and do not send it. If the connector has no suitable backlink rows or contact data, state that and point the user to the relevant SEO Studio backlink or research area. Do not claim a complete live backlink index, authority score, or guaranteed placement.

## Connected SEO Studio app

Use the live MCP tool catalog and schemas. Read calls are limited to websites the account can access. Before project writes, audit/rank actions, or paid provider calls, explain the action and any displayed estimate and get the user's explicit approval; only then set `confirmed: true`. Never claim a write or paid lookup happened before the confirmed call succeeds. Use returned dates and sources, and label missing data rather than filling gaps.
