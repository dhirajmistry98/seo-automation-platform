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
5. If the goal includes rank tracking, summarize existing position evidence, then offer `create_rank_tracker` or `add_rank_tracking_keywords`. Explain the schedule and get explicit approval before calling with `confirmed: true`.

## Limits

The connected app can update project context, save keywords, configure rank tracking, and queue an audit after explicit user approval. It cannot create a website or connect Google. Never claim a change was saved unless the tool confirms it. Use only tools exposed by the connected SEO Studio app.

## Connected SEO Studio app

Use the live MCP tool catalog and schemas. Read calls are limited to websites the account can access. Before project writes, audit/rank actions, or paid provider calls, explain the action and any displayed estimate and get the user's explicit approval; only then set `confirmed: true`. Never claim a write or paid lookup happened before the confirmed call succeeds. Use returned dates and sources, and label missing data rather than filling gaps.
