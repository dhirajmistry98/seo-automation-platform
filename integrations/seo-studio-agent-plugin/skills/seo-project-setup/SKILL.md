---
name: seo-project-setup
description: Use when the user wants to prepare an SEO Studio website workspace, clarify goals, or decide which data sources to connect.
---

# SEO project setup

## Goal

Prepare the website, goals, market, competitors, and data-source checklist so the user can get useful results from SEO Studio's other workflows.

## Setup

1. Call `list_websites`. Reuse the selected website and its existing saved data; ask which site to use if more than one fits.
2. Call `get_full_seo_review` and note the available website context, reports, competitors, search data, and missing or stale sources. Read additional areas with `get_site_data` only when needed.
3. Gather only missing context: target market and language, business goal, main products or services, audience, known search competitors, and priority pages. Confirm any inference about the business before using it as fact.
4. Return a compact setup brief with confirmed context, connected sources, gaps, and the next setup steps. Link to `/dashboard/websites` to add or verify a site and `/dashboard/integrations` to connect Search Console or Analytics.
5. If the goal includes rank tracking, summarize existing `position_tracking` or `search_queries` evidence when present and direct the user to `/dashboard/search-insights` to add keywords or schedule checks. State that this MCP connection cannot add keywords or start scheduled checks.

## Limits

This connector is read-only for website and project setup. It cannot create a website, save project context, add competitors, connect Google, add rank-tracking keywords, or schedule checks. Never claim any setup change was saved. Do not use OpenSEO-specific tools or data; use only tools exposed by the connected SEO Studio app.
