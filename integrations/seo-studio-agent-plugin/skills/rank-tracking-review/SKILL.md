---
name: rank-tracking-review
description: Use when the user asks about existing keyword positions, movements, or ranking changes in SEO Studio.
---

# Rank tracking review

## Goal

Explain recorded keyword positions and movement without confusing Search Console averages with daily rank checks.

## Research

1. Select the website with `list_websites`, then call `get_full_seo_review`.
2. Read available `position_tracking`, `search_queries`, and `research_imports` rows with `get_site_data` until the relevant pages are complete.
3. Compare periods, markets, devices, providers, and keyword sets only when they match. If they do not, show separate observations instead of a change figure.
4. Identify rises, drops, and near-page-one opportunities using returned keyword, position, date, and landing page. Label Search Console average position as an average across impressions.

## Deliver

Show a short movement table with keyword, source and period, current observation, prior comparable observation, and recommended action. Explain missing or stale runs. This connector cannot add keywords or start a rank-tracking run; point the user to Position Tracking in SEO Studio for those actions.
