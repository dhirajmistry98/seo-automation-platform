---
name: keyword-research-tracking
description: "Research, cluster and track keywords using real Search Console data and approved provider lookups. Use for keyword ideas, clusters, rank tracking and quick wins."
license: Apache-2.0
metadata:
  author: seo-studio
  version: "1.0"
---

# Keyword Research Tracking

## Workflow
1. Start with `get_keyword_opportunities` and `get_search_console_performance` for queries the site already ranks for.
2. Use `suggest_keyword_ideas` (free autocomplete, no volume) for new seeds; use `research_keywords` / `get_keyword_metrics` only after the user approves the estimated cost.
3. Cluster by search intent (informational, commercial, transactional, navigational) and map each cluster to one page.
4. Quick wins: positions about 8-20 with meaningful impressions. Show the actual impressions and positions.
5. Offer `save_keywords` and `create_rank_tracker` (both need approval).

## Rules
- Use only data returned by SEO Studio tools. State the source and date of every figure. If a source is not connected or returned nothing, say so; never estimate, invent or round up metrics.
- Never promise rankings, traffic or citations.
- Changes to a website are proposed with `propose_change` and wait for the user's approval in SEO Studio. Never claim a change is live until `verify_change` confirms it.
