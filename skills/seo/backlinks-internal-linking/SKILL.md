---
name: backlinks-internal-linking
description: "Find internal-linking and backlink improvements: orphan pages, anchors, link depth, broken and redirected links. Use for link structure work."
license: Apache-2.0
metadata:
  author: seo-studio
  version: "1.0"
---

# Backlinks Internal Linking

## Workflow
1. Call `get_audit_pages` and `get_audit_issues` for broken, redirected and `javascript:` or http links.
2. Find pages with few internal links pointing to them and high-value pages that should receive more, using the crawl data.
3. Propose specific source page, anchor text and target URL triples; each must read naturally in context.
4. Create `propose_change` entries (kind `internal_link`) and verify afterwards.

## Rules
- Use only data returned by SEO Studio tools. State the source and date of every figure. If a source is not connected or returned nothing, say so; never estimate, invent or round up metrics.
- Never promise rankings, traffic or citations.
- Changes to a website are proposed with `propose_change` and wait for the user's approval in SEO Studio. Never claim a change is live until `verify_change` confirms it.
