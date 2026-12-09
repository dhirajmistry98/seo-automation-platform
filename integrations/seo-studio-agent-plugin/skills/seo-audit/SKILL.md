---
name: seo-audit
description: Use when the user asks for an SEO audit, technical issues, page health, or what to fix first on a website in SEO Studio.
---

# SEO audit

1. Call `list_websites` and use only a website the account can access. Ask which website if several fit.
2. Call `get_live_seo_data` and `get_full_seo_review`. Read all remaining `audits`, `issues`, `pages`, `pagespeed`, and `ai_readiness` rows with `get_site_data` when an area reports `more=true`.
3. If the user explicitly wants a fresh check, call `run_graded_report` for the selected domain. It checks at most ten live pages and does not save a crawl.
4. Choose one or two fixes using returned severity, affected URLs, and search evidence. Give the exact page and change, explain why it matters, and separate measured results from an inference.

State the observation dates and missing sources. Do not claim a complete crawl or promise a ranking. For a durable site audit, direct the user to SEO Studio's Site Audit page.
