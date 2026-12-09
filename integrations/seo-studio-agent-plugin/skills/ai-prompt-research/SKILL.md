---
name: ai-prompt-research
description: Use when the user wants question ideas for AI visibility checks or wants to understand which saved prompts mention their brand.
---

# AI prompt research

Find the site with `list_websites`, then call `get_full_seo_review` and read `ai_engine_results`, `ai_answers`, and `search_queries` through `get_site_data`. Derive candidate customer questions from real queries and site topics; label these as proposed prompts. Summarize existing observed answers separately, with engine and date. The connector cannot start or schedule a new AI answer check, so direct the user to SEO Studio's AI Visibility area if they want to test the proposed prompts. Do not claim an untested question has a citation or mention.
