---
name: local-seo
description: Use when the user asks about local listings, their Google Business Profile, reviews, or local search visibility.
---

# Local SEO review

## Goal

Review the business's saved local presence and give location-specific fixes supported by the returned data.

## Research

1. Select the website with `list_websites` and call `get_full_seo_review`.
2. Read available `local_listings`, `business_profile`, `business_profile_reviews`, and `business_profile_review_items` with `get_site_data`, following `hasMore`.
3. Compare business name, address, phone, categories, hours, and profile details only when the saved rows contain those fields. Summarize review themes from returned review text, separating praise from complaints.
4. Record the location, provider, and observation date. If an area is missing, explain how to connect Business Profile or run the local check in SEO Studio.

## Deliver

Give the top three location-specific actions with the exact listing or profile field to inspect, evidence, and how the user can verify the fix. Do not claim a live Maps ranking, nearby competitor count, or posted review reply without returned evidence. The connector can read saved profile, review and update data, but cannot edit the Business Profile or reply to reviews.

## Connected SEO Studio app

Use the live MCP tool catalog and schemas. Read calls are limited to websites the account can access. Before project writes, audit/rank actions, or paid provider calls, explain the action and any displayed estimate and get the user's explicit approval; only then set `confirmed: true`. Never claim a write or paid lookup happened before the confirmed call succeeds. Use returned dates and sources, and label missing data rather than filling gaps.
