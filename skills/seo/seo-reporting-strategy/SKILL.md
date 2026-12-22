---
name: seo-reporting-strategy
description: "Produce SEO reports and prioritised strategy from saved audits, Search Console, Analytics and rank data. Use for monthly reports, roadmaps and executive summaries."
license: Apache-2.0
metadata:
  author: seo-studio
  version: "1.0"
---

# Seo Reporting Strategy

## Workflow
1. Call `get_full_seo_review` and `get_live_seo_data`, then page through areas marked more=true.
2. Report: what changed (with dates), what is broken (issues by severity), what is working (queries/pages), and what is unknown (missing sources).
3. Prioritise actions by impact and effort using the evidence; give an owner and a verification step for each.
4. If the user wants a file, generate it with an approved skill such as xlsx, docx or pdf via `run_skill_script`.

## Rules
- Use only data returned by SEO Studio tools. State the source and date of every figure. If a source is not connected or returned nothing, say so; never estimate, invent or round up metrics.
- Never promise rankings, traffic or citations.
- Changes to a website are proposed with `propose_change` and wait for the user's approval in SEO Studio. Never claim a change is live until `verify_change` confirms it.
