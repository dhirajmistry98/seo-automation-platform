---
name: competitor-analysis
description: Use when the user names one competitor and wants an evidence-based comparison with their own SEO data.
---

# Competitor analysis

## Goal

Compare one named competitor with the user's own site and turn the evidence into a small number of useful actions.

## Research

1. Find the user's accessible website with `list_websites`; the competitor does not need to be an SEO Studio website. Ask for the competitor domain if it is unclear.
2. Call `get_full_seo_review`. Read available `competitors`, `search_queries`, `pages`, and `research_imports` with `get_site_data`, following `hasMore` for relevant areas.
3. Call `discover_competitors` only when the user asks for a fresh public Google comparison. It saves a dated report, so say that before using it.
4. Compare returned query overlap and evidence links with the user's own pages. Identify the provider and date of any uploaded competitor ranking or backlink export. Do not mix those metrics with a different period or market.

## Deliver

Explain why the competitor was selected, where it appears in the evidence, and one or two content or page opportunities. Cite the returned URLs and dates. State when the data cannot establish its complete keyword set, exact traffic, backlink profile, or sales performance.

## Connected SEO Studio app

Use the live MCP tool catalog and schemas. Read calls are limited to websites the account can access. Before project writes, audit/rank actions, or paid provider calls, explain the action and any displayed estimate and get the user's explicit approval; only then set `confirmed: true`. Never claim a write or paid lookup happened before the confirmed call succeeds. Use returned dates and sources, and label missing data rather than filling gaps.
