---
name: website-performance
description: "Analyse page speed and Core Web Vitals from saved PageSpeed and field data and from browser tests. Use for speed, LCP, CLS and INP questions."
license: Apache-2.0
metadata:
  author: seo-studio
  version: "1.0"
---

# Website Performance

## Workflow
1. Read saved PageSpeed/CrUX areas via `get_full_seo_review` then `get_site_data`. Distinguish lab data from field data.
2. For a fresh measurement, `run_site_tests` with suite `performance` (browser worker) and read `get_site_test_results`.
3. Tie each recommendation to a measured cause: large images, render-blocking resources, long tasks, layout shift sources.
4. Re-measure after changes and compare like with like (same device profile).

## Rules
- Use only data returned by SEO Studio tools. State the source and date of every figure. If a source is not connected or returned nothing, say so; never estimate, invent or round up metrics.
- Never promise rankings, traffic or citations.
- Changes to a website are proposed with `propose_change` and wait for the user's approval in SEO Studio. Never claim a change is live until `verify_change` confirms it.
