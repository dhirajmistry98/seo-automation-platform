---
name: backlink-review
description: Use when the user asks about backlinks, referring pages, link quality, or which existing links need attention.
---

# Backlink review

## Goal

Use saved backlink evidence to find links worth checking and realistic next outreach opportunities.

## Research

1. Select an accessible site with `list_websites`, then call `get_backlink_report` and `get_full_seo_review`.
2. Page through available `backlinks` and `research_imports` areas with `get_site_data` when the returned summary reports more rows.
3. Separate SEO Studio checks from uploaded provider exports. Name each source and observation date. Inspect source URL, target URL, anchor, and status only when those fields exist.
4. Group evidence into working links, links needing verification, and possible prospects. Do not call an unverified link lost or an uncontacted site a prospect that agreed to link.

## Deliver

Return a compact table with link or domain, evidence, why it matters, and next action. State exactly which dataset the counts cover. SEO Studio does not provide a comprehensive live backlink index through this connector, so do not infer domain-wide totals, authority scores, or competitor link counts from saved rows.
