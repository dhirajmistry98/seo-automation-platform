---
name: ai-visibility-audit
description: Use when the user asks how their site appears in AI answers or wants GEO, AEO, or LLMO readiness findings.
---

# AI visibility audit

## Goal

Explain both how prepared the site is for AI discovery and what saved AI answer checks observed. These are different measurements.

## Research

1. Choose the user's website with `list_websites` and call `get_full_seo_review`.
2. Read available `ai_readiness`, `ai_engine_results`, and `ai_answers` areas with `get_site_data`, following every `hasMore` page needed for the requested period.
3. Record the date, engine, prompt, and cited source for each observed answer when returned. Identify readiness checks separately, including crawl access, rendered content, and structured data only where measured.
4. Compare runs only when their prompts, engines, and periods are comparable. Mark a missing connection or absent run as missing evidence, never as a failed visibility result.

## Deliver

Start with a verdict that names the most important supported action. Show two small sections: technical readiness and observed AI answers. For each recommendation, include its exact source finding and affected page. Suggest content clarity, schema, or crawl fixes only when the saved audit supports them. Do not turn a readiness grade into a claimed citation, market share, or promise of future inclusion.

## Connected SEO Studio app

Use the live MCP tool catalog and schemas. Read calls are limited to websites the account can access. Before project writes, audit/rank actions, or paid provider calls, explain the action and any displayed estimate and get the user's explicit approval; only then set `confirmed: true`. Never claim a write or paid lookup happened before the confirmed call succeeds. Use returned dates and sources, and label missing data rather than filling gaps.
