---
name: content-optimization
description: "Optimise existing content for search intent, depth, structure, internal links and E-E-A-T. Use for rewrite, refresh and content-gap requests."
license: Apache-2.0
metadata:
  author: seo-studio
  version: "1.0"
---

# Content Optimization

## Workflow
1. Call `search_site_knowledge` and `get_audit_pages` to see what the page currently says, and `get_search_console_performance` for its queries.
2. Identify gaps: unanswered questions, thin sections, missing headings for sub-topics, no FAQ, no author/date/sources.
3. Write specific edits (heading, paragraph, list) the user can accept; keep their facts and brand voice, add no unverifiable claims.
4. Use `propose_change` (kind `content`) for WordPress posts so the user can review a before/after.

## Rules
- Use only data returned by SEO Studio tools. State the source and date of every figure. If a source is not connected or returned nothing, say so; never estimate, invent or round up metrics.
- Never promise rankings, traffic or citations.
- Changes to a website are proposed with `propose_change` and wait for the user's approval in SEO Studio. Never claim a change is live until `verify_change` confirms it.
