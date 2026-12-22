---
name: ai-search-visibility
description: "Measure and improve brand visibility inside AI answers using saved AI-visibility checks. Use when asked whether AI assistants mention or cite the brand."
license: Apache-2.0
metadata:
  author: seo-studio
  version: "1.0"
---

# Ai Search Visibility

## Workflow
1. Call `get_site_data` with the AI-visibility area from `get_full_seo_review`, and `get_live_seo_data` for context.
2. Report mention and citation observations with provider, prompt and timestamp. They are samples, not a ranking.
3. Identify prompts where competitors are cited and the brand is not; propose the page or content that would answer the prompt better.
4. Recheck on a later date; never claim improvement without new dated observations.

## Rules
- Use only data returned by SEO Studio tools. State the source and date of every figure. If a source is not connected or returned nothing, say so; never estimate, invent or round up metrics.
- Never promise rankings, traffic or citations.
- Changes to a website are proposed with `propose_change` and wait for the user's approval in SEO Studio. Never claim a change is live until `verify_change` confirms it.
