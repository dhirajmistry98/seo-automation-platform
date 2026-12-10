---
name: ai-prompt-research
description: Use when the user wants question ideas for AI visibility checks or wants to understand which saved prompts mention their brand.
---

# AI prompt research

## Goal

Find useful customer questions to test in AI search and explain what the saved AI answer checks actually observed.

## Research

1. Select an accessible website with `list_websites`. Ask which site to use if more than one fits.
2. Call `get_full_seo_review`. Page through available `search_queries`, `ai_engine_results`, and `ai_answers` with `get_site_data` until `hasMore` is false.
3. Derive proposed questions from returned search queries, site topics, and the user's stated market. Keep proposed questions separate from prompts already tested in SEO Studio.
4. For tested prompts, report the engine, date, brand mention, citation, and answer evidence only when present in the returned rows. Do not combine incompatible engines or observation periods into one figure.

## Deliver

Give a short table with question, source topic, test status, and reason to prioritize it. Follow with observed findings and the next three prompts to run. Label untested ideas clearly. The connector cannot start or schedule a new AI answer check; direct the user to SEO Studio's AI Visibility area for that action. Never claim an untested prompt has a mention or citation.

## Connected SEO Studio app

Use the live MCP tool catalog and schemas. Read calls are limited to websites the account can access. Before project writes, audit/rank actions, or paid provider calls, explain the action and any displayed estimate and get the user's explicit approval; only then set `confirmed: true`. Never claim a write or paid lookup happened before the confirmed call succeeds. Use returned dates and sources, and label missing data rather than filling gaps.
