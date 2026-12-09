---
name: seo-report
description: Use when the user asks for a shareable SEO summary, client check-in, or report from their SEO Studio data.
---

# SEO report

1. Choose an accessible website with `list_websites`. Call `get_live_seo_data` and `get_full_seo_review`; read any area needed for the requested report with `get_site_data` until `hasMore` is false.
2. Write a concise verdict, the most important action, a short evidence table with dates and sources, and a prioritized plan. State missing data and limitations. Separate observed figures from estimated benefits.
3. If the host can create a file, make a self-contained HTML report with inline CSS, no scripts or external requests, and a print stylesheet. Keep it accessible on mobile. The MCP server currently has no tool to save generated HTML to SEO Studio, so do not claim the file was stored there.
4. For an SEO Studio saved snapshot and print-to-PDF flow, direct the user to `https://seostudio.vercel.app/dashboard/report` and its report controls. Do not create or publish a public share link without an explicit user request.

In chat, give the verdict, leading recommendation, and the actual file or app link available. Never invent a report ID or sharing URL.
