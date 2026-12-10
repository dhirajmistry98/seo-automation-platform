---
name: seo-report
description: Use when the user asks for a shareable SEO summary, client check-in, or report from their SEO Studio data.
---

# SEO report

## Goal

Turn finished SEO research into a short report the user can read on a phone or print to PDF. Give the verdict and leading action in chat; put the supporting evidence in the report.

## Before writing

1. Choose an accessible website with `list_websites`. Call `get_live_seo_data` and `get_full_seo_review`.
2. Read every area needed for the requested subject and period with `get_site_data` until `hasMore` is false. State when a source is missing, failed, or old.
3. Check whether the conversation already contains a report about the same site and period. If so, treat the request as a revision and preserve the useful evidence. Do not fabricate a saved SEO Studio report ID.

## Write the report

1. Use a title naming the site, subject, and period. Open with one verdict sentence that identifies the first action and the number or finding that decides it.
2. Give one to three prioritized actions. For each, include the affected page or query, the exact change, two or three evidence-backed reasons, and a way to check the outcome later.
3. Add a small evidence table with dates and providers, then a short “How this report was made” section. Separate observed figures from proposed benefits. Remove unsupported superlatives and repeated claims.
4. If the host can create a file, write a self-contained HTML page with inline CSS, no scripts or external requests, accessible mobile layout, and a print stylesheet. Review the finished artifact before linking it.

## Save and share

SEO Studio's MCP server currently has no tool to save generated HTML. Do not claim a local HTML file was stored in the app or invent a report ID. For an SEO Studio saved snapshot and print-to-PDF flow, point the user to `https://seostudio.vercel.app/dashboard/report` and its report controls. Do not create or publish a public share link without an explicit user request.

## Deliver

In chat, give the verdict, leading recommendation, and the actual file or app link available. Keep the full report out of the chat message.

## Connected SEO Studio app

Use the live MCP tool catalog and schemas. Read calls are limited to websites the account can access. Before project writes, audit/rank actions, or paid provider calls, explain the action and any displayed estimate and get the user's explicit approval; only then set `confirmed: true`. Never claim a write or paid lookup happened before the confirmed call succeeds. Use returned dates and sources, and label missing data rather than filling gaps.
