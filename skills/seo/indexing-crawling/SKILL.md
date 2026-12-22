---
name: indexing-crawling
description: "Diagnose indexing and crawling: Search Console index status, robots rules, sitemaps, canonical conflicts, crawl budget. Use when pages are not indexed."
license: Apache-2.0
metadata:
  author: seo-studio
  version: "1.0"
---

# Indexing Crawling

## Workflow
1. Call `inspect_urls` (up to 10 URLs) for Google's own coverage and canonical verdict.
2. Cross-check with `get_audit_pages` (status, robots, canonical) and sitemap issues from `get_audit_issues`.
3. Name the specific cause per URL: noindex, blocked by robots, canonicalised elsewhere, soft 404, redirect, not discovered.
4. Propose the exact fix and, after the user applies it, re-run `inspect_urls` and `verify_change`.

## Rules
- Use only data returned by SEO Studio tools. State the source and date of every figure. If a source is not connected or returned nothing, say so; never estimate, invent or round up metrics.
- Never promise rankings, traffic or citations.
- Changes to a website are proposed with `propose_change` and wait for the user's approval in SEO Studio. Never claim a change is live until `verify_change` confirms it.
