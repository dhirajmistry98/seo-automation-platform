---
name: competitive-landscape
description: Use when the user asks who competes with their website in search or wants an overview of competing domains and topics.
---

# Competitive landscape

## Goal

Map the domains that compete for the user's search topics and identify the clearest content gaps.

## Research

1. Select the user's website with `list_websites`. Call `get_full_seo_review` and read available `competitors`, `search_queries`, and `research_imports` pages with `get_site_data`.
2. If the user requests a current comparison, call `discover_competitors` for the site's market. Tell the user this searches public Google results and saves a dated report in SEO Studio.
3. For each candidate, record the specific query or evidence link that explains its presence. Distinguish a direct business rival from an information site, marketplace, or other domain that shares a search result.
4. Compare only overlapping observed topics. Treat uploaded exports according to their named provider and date.

## Deliver

Show a short competitor table with domain, type, evidence, shared topic, and recommended response. Identify one or two gaps that the user's site can address. Do not invent organic traffic, total ranking keywords, backlink totals, or market share; the connector does not have a complete competitor index.

## Connected SEO Studio app

Use the live MCP tool catalog and schemas. Read calls are limited to websites the account can access. Before project writes, audit/rank actions, or paid provider calls, explain the action and any displayed estimate and get the user's explicit approval; only then set `confirmed: true`. Never claim a write or paid lookup happened before the confirmed call succeeds. Use returned dates and sources, and label missing data rather than filling gaps.
