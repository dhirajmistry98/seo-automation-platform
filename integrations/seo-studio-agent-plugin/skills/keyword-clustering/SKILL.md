---
name: keyword-clustering
description: Use when the user wants to group saved or researched keywords into topics and map them to existing or proposed pages.
---

# Keyword clustering

Call `list_websites`, `get_full_seo_review`, and then page through `search_queries`, `keyword_lists`, and `pages` with `get_site_data`. Use `get_keyword_opportunities` for known content gaps. Group only returned keywords by shared topic and likely intent; mark intent as an inference. Map a cluster to a crawled page when its URL and content fit, otherwise propose a new page. Note conflicting pages that target the same intent. Show source and date for every metric. This skill does not save tags or change pages; if the user wants to persist the plan, point them to Keyword Lists in SEO Studio.
