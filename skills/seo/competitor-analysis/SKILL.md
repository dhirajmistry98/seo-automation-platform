---
name: competitor-analysis
description: "Analyse search competitors: who ranks for the same topics, their strengths, content and link gaps. Use for competitor comparisons."
license: Apache-2.0
metadata:
  author: seo-studio
  version: "1.0"
---

# Competitor Analysis

## Workflow
1. Call `get_project_context` for saved competitors; otherwise `discover_competitors` (needs approval) lists live search competitors with evidence links.
2. Use `get_ranked_keywords` or `find_serp_competitors` only after cost approval.
3. Compare on measurable items: topics covered, ranking pages, page types, schema, freshness. Cite the URL for each claim.
4. Finish with a prioritised gap list and the one page to create or improve first.

## Rules
- Use only data returned by SEO Studio tools. State the source and date of every figure. If a source is not connected or returned nothing, say so; never estimate, invent or round up metrics.
- Never promise rankings, traffic or citations.
- Changes to a website are proposed with `propose_change` and wait for the user's approval in SEO Studio. Never claim a change is live until `verify_change` confirms it.
