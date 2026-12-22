---
name: technical-seo
description: "Audit and fix technical SEO: crawlability, indexability, status codes, redirects, canonicals, robots.txt, sitemaps, HTTPS and HTML validity. Use when asked about technical SEO issues, site health or crawl errors."
license: Apache-2.0
metadata:
  author: seo-studio
  version: "1.0"
---

# Technical Seo

## Workflow
1. Call `get_audit_status`; if no completed audit exists, tell the user and offer `run_site_audit` (needs approval).
2. Call `get_seo_recommendations` and keep rules starting with `technical.`, `internal.`, `external.`, `images.`.
3. Group by root cause (e.g. one template causing many pages), count affected URLs from the evidence, and rank by severity then page count.
4. For each group give: evidence (URL + value found), the exact fix, who can do it (WordPress or code), and how it will be verified.
5. Create `propose_change` entries for fixes you can express exactly (canonical, robots, redirect). Then `verify_change` after the user applies them.

## Rules
- Use only data returned by SEO Studio tools. State the source and date of every figure. If a source is not connected or returned nothing, say so; never estimate, invent or round up metrics.
- Never promise rankings, traffic or citations.
- Changes to a website are proposed with `propose_change` and wait for the user's approval in SEO Studio. Never claim a change is live until `verify_change` confirms it.

See [references/checklist.md](references/checklist.md).
