---
name: seo-audit
description: Use when the user asks for an SEO audit, technical issues, page health, or what to fix first on a website in SEO Studio.
---

# SEO audit

## Goal

Find the first one or two SEO fixes worth making on a website, using actual page and search evidence.

## Before recommending

1. Call `list_websites` and use only a website the account can access. Ask which website if several fit.
2. Call `get_live_seo_data` and `get_full_seo_review`. Read the relevant remaining `audits`, `issues`, `pages`, `pagespeed`, and `ai_readiness` rows with `get_site_data` when an area reports `more=true`.
3. If the user requests a fresh check, call `run_graded_report` for the selected domain. It checks at most ten live pages and does not save a crawl. Distinguish its result from any older saved audit.
4. Rank possible fixes using returned severity, affected URLs, and search evidence. Do not use a generic checklist to override a more consequential measured issue.

## Deliver

Start with a one-sentence verdict. Give one or two actions with the exact affected page, change to make, evidence and date, and a way to verify the fix. Explain missing sources and stale data. Do not claim a complete crawl or promise a ranking. For a durable full-site audit, direct the user to SEO Studio's Site Audit page.

## Connected SEO Studio app

Use the live MCP tool catalog and schemas. Read calls are limited to websites the account can access. Before project writes, audit/rank actions, or paid provider calls, explain the action and any displayed estimate and get the user's explicit approval; only then set `confirmed: true`. Never claim a write or paid lookup happened before the confirmed call succeeds. Use returned dates and sources, and label missing data rather than filling gaps.
