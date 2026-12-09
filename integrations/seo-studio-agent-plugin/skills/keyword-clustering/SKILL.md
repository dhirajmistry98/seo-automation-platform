---
name: keyword-clustering
description: Use when the user wants to group saved or researched keywords into topics and map them to existing or proposed pages.
---

# Keyword clustering

## Goal

Organize actual search phrases into page topics, so each page has a clear purpose and nearby terms stay together.

## Research

1. Select a site with `list_websites` and call `get_full_seo_review`.
2. Page through available `search_queries`, `keyword_lists`, and `pages` with `get_site_data`. Call `get_keyword_opportunities` for supported content gaps.
3. Group returned phrases by topic and likely search intent. Mark intent labels as an inference from the words and site context.
4. Map a cluster to an existing crawled page only when its URL and returned content fit. Otherwise propose a new page. Flag two pages targeting the same intent as a possible conflict, not a proven ranking problem.

## Deliver

Use a table with cluster, phrases, evidence and date, target page, and next action. Order clusters by the site's real impressions, positions, and business relevance when available. Do not invent search volume or difficulty. This connector cannot save tags or edit pages; direct the user to SEO Studio Keyword Lists if they want to persist the plan.
