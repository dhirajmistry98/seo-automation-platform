---
name: geo-aeo-llmo
description: "Optimise for generative and answer engines (GEO, AEO, LLMO): answer-first content, entity clarity, citations, FAQ and schema, AI-crawler access. Use for AI-search readiness."
license: Apache-2.0
metadata:
  author: seo-studio
  version: "1.0"
---

# Geo Aeo Llmo

## Workflow
1. Call `verify_change` with a page URL to read AI-readiness facts: AI crawler access in robots.txt, llms.txt, schema types, structure.
2. List pages that answer a question in the first 40-60 words versus those that bury the answer (from page content).
3. Recommend: answer-first intros, Q&A headings, FAQPage/Article/Organization schema, clear authorship, original data and sources, unblocked AI crawlers if the user wants inclusion.
4. State clearly that readiness signals are not rankings or citations.

## Rules
- Use only data returned by SEO Studio tools. State the source and date of every figure. If a source is not connected or returned nothing, say so; never estimate, invent or round up metrics.
- Never promise rankings, traffic or citations.
- Changes to a website are proposed with `propose_change` and wait for the user's approval in SEO Studio. Never claim a change is live until `verify_change` confirms it.
