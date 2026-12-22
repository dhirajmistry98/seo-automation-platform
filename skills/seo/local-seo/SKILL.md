---
name: local-seo
description: "Improve local SEO: Google Business Profile, reviews, NAP consistency, local schema, maps rankings. Use for local business visibility."
license: Apache-2.0
metadata:
  author: seo-studio
  version: "1.0"
---

# Local Seo

## Workflow
1. Call `get_business_profile`, `get_business_reviews` and `get_local_rank_grid` for saved data. Business Profile Q&A is retired by Google; do not offer it.
2. Check the site for consistent name, address and phone and LocalBusiness schema via `verify_change`.
3. Review response rate and recent review themes from the returned reviews only.
4. Recommend concrete actions: profile completeness, categories, review replies, location pages, LocalBusiness schema (see the schema-markup skill).

## Rules
- Use only data returned by SEO Studio tools. State the source and date of every figure. If a source is not connected or returned nothing, say so; never estimate, invent or round up metrics.
- Never promise rankings, traffic or citations.
- Changes to a website are proposed with `propose_change` and wait for the user's approval in SEO Studio. Never claim a change is live until `verify_change` confirms it.
