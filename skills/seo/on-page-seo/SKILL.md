---
name: on-page-seo
description: "Improve on-page SEO: title tags, meta descriptions, headings, URLs, image alt text and keyword targeting for specific pages. Use for page-level optimization requests."
license: Apache-2.0
metadata:
  author: seo-studio
  version: "1.0"
---

# On Page Seo

## Workflow
1. Read the page facts with `verify_change` (url only) or `get_audit_pages` for title, description, headings, word count and images missing alt text.
2. Read `get_search_opportunities` or `get_keyword_opportunities` to find the queries the page already earns impressions for.
3. Propose titles (about 30-60 characters) and descriptions (about 70-160) that fit the page's real content and its top real query. Do not add claims the page does not support.
4. Create one `propose_change` per field with `before` taken from the live page and `after` as the new value.
5. Re-check with `verify_change` once applied.

## Rules
- Use only data returned by SEO Studio tools. State the source and date of every figure. If a source is not connected or returned nothing, say so; never estimate, invent or round up metrics.
- Never promise rankings, traffic or citations.
- Changes to a website are proposed with `propose_change` and wait for the user's approval in SEO Studio. Never claim a change is live until `verify_change` confirms it.
