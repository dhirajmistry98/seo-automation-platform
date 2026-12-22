---
name: off-page-seo
description: "Plan off-page SEO: backlink profile health, link-building opportunities, brand mentions and authority signals from saved data. Use for link and authority questions."
license: Apache-2.0
metadata:
  author: seo-studio
  version: "1.0"
---

# Off Page Seo

## Workflow
1. Call `get_backlink_report` for saved checks and uploaded exports. Note it is not a complete index.
2. If the user approves a paid lookup, `get_backlinks_overview` and `get_backlinks_profile` give provider data (ask first; they cost money).
3. Compare referring-domain counts and anchor distribution against the data returned only; flag missing data.
4. Suggest outreach targets only from domains present in the data or competitor reports, with the evidence link.

## Rules
- Use only data returned by SEO Studio tools. State the source and date of every figure. If a source is not connected or returned nothing, say so; never estimate, invent or round up metrics.
- Never promise rankings, traffic or citations.
- Changes to a website are proposed with `propose_change` and wait for the user's approval in SEO Studio. Never claim a change is live until `verify_change` confirms it.
