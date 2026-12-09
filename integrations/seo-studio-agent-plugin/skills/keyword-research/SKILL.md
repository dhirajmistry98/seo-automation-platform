---
name: keyword-research
description: Use when the user asks for keyword ideas, search queries, content opportunities, or topics to write about for a connected website.
---

# Keyword research

1. Select an accessible domain with `list_websites` and call `get_keyword_opportunities` and `get_full_seo_review`.
2. Read the full `search_queries` and `keyword_lists` areas with `get_site_data` if available. For seed phrases, call `suggest_keyword_ideas`; Google Autocomplete ideas are suggestions, not measured search volume.
3. If the user uploaded keyword exports, call `get_saved_research_imports` and identify their source and observation date.
4. Group candidate terms by topic and page intent. Prioritize real Search Console impressions, current position, and content gaps. Quote volume or difficulty only when an uploaded source actually provides it.

Return a small table of phrase, evidence, suggested page, and next action. Do not claim that a suggestion already ranks or that a keyword has a specific monthly volume without supporting data.
