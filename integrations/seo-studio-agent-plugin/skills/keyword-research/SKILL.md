---
name: keyword-research
description: Use when the user asks for keyword ideas, search queries, content opportunities, or topics to write about for a connected website.
---

# Keyword research

## Goal

Find keyword opportunities grounded in the site's own search performance and clearly label unmeasured ideas.

## Research

1. Select an accessible domain with `list_websites`; ask which site to use if the request is ambiguous.
2. Call `get_keyword_opportunities` and `get_full_seo_review`. Page through available `search_queries` and `keyword_lists` with `get_site_data`.
3. For user supplied seed phrases, call `suggest_keyword_ideas`. Google Autocomplete returns suggestions, not monthly search volume or evidence that the site ranks.
4. If keyword exports exist, call `get_saved_research_imports`. Name the provider and observation date before quoting volume or difficulty from those rows.
5. Group terms by topic and likely page intent. Prioritize real Search Console impressions, current average position, and content gaps; mark intent and likely benefit as inferences.

## Deliver

Return a small table of phrase, measured evidence or idea source, suitable page, and next action. Add the report period and the most important missing data. Never turn Autocomplete suggestions into measured demand or imply that one average position is a fixed daily rank.

## Connected SEO Studio app

Use the live MCP tool catalog and schemas. Read calls are limited to websites the account can access. Before project writes, audit/rank actions, or paid provider calls, explain the action and any displayed estimate and get the user's explicit approval; only then set `confirmed: true`. Never claim a write or paid lookup happened before the confirmed call succeeds. Use returned dates and sources, and label missing data rather than filling gaps.
