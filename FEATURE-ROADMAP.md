# SEO Studio production review and Semrush comparison

Updated 30 November 2026 (Asia/Kolkata). Changes are in `/Users/dhiraj/seo-automation-platform`; they have not been deployed.

## Release recommendation

The on-demand technical SEO toolkit, Search Console analysis and new export-based research workflows are candidates for a staged release. Local automated checks and database tests support this recommendation, but they do not replace a signed-in acceptance run against your real Google property. Scheduled reports and alerts are implemented; production scheduling still needs its configuration and an observed successful run.

Your latest choice was to keep competitive features based on uploaded exports. The configured Semrush key previously returned HTTP 403 from v4 and an invalid-key response from the legacy API. No working live Semrush connection is claimed or required by the new import workflows.

## What changed

| Area | Implemented behavior | Where to use it |
| --- | --- | --- |
| Performance charts | Google data, imported history and site score sources; Worldwide, US, UK, Canada and more countries; line, area and column views; up to two independently labeled metric axes; date ranges and accessible data tables | SEO overview |
| Sparse and missing data | One observation becomes a compact metric summary. Missing values stay unavailable. Daily Google history uses dated rows, rather than charting multi-day totals as one day's traffic. Empty country views do not borrow another country's data | SEO overview |
| Keyword research | Validated CSV imports with source, domain, country, device and observation date; volume, difficulty and CPC when present; comparison of your own and a competitor's matching exports | Research → uploaded exports |
| Independent rankings | Imported whole-number rankings, distribution chart and earlier-snapshot comparison. An explicitly checked unranked query can be a loss; an omitted row alone cannot | Research → Independent rankings |
| Backlinks | Imported discovered links, target-domain validation, live/new/lost/unknown breakdown, source and target URLs, anchors and follow status, comparison with earlier matching exports | Research → Discovered backlinks |
| Maps rankings | Coordinate-based geographic grid, keyword selection, rank colors, top-three counts and underlying coordinates | Research → Maps ranking grid |
| Domain history | Dated traffic estimates, organic keywords, referring domains, AI visibility and mentions, when supplied in a CSV | Research → Domain trend history |
| Client reports | Branded saved snapshots, browser print/PDF, imported-data summaries, private saved reports and optional expiring read-only links | Website report → Saved reports and delivery |
| Sharing | Seven- or thirty-day expiry, token hashes in storage, link replacement and revocation, tenant-scoped management; shares stop working after site removal or workspace transfer | Saved report controls |
| Report schedules | Weekly/monthly snapshots, in-app notification, optional email to the member who saves the settings | Report schedule controls; requires production scheduler |
| Alerts | Daily in-app alerts for additional critical audit issues, health-score declines and imported ranking drops, with configurable thresholds and deduplication | Report settings; requires production scheduler and newer observations |
| Responsive UI | Fixed the chart CSS collision, wrapped controls, retained mobile section picker, responsive import forms and scrollable tables, dark-theme chart colors | Overview, Search Insights, Research, reports |

Imports accept comma, semicolon and tab-separated files, including quoted fields, up to 1 MB and 1,000 rows. The UI validates and previews rows before saving. Identical uploads are deduplicated. Saved-history pickers show the most recent 50 imports and 30 client reports. Export files may be samples; counts describe their supplied rows.

Reports preserve source dates. Saving or emailing a report does not fetch new provider data. Email contains a sign-in link, not an automatically public report. Public sharing is a separate action. Ambiguous email delivery is marked unconfirmed and is not automatically resent, avoiding duplicate messages.

## Colors

The existing orange brand remains `#FF6A00`, with warm white `#F3EFEA` and charcoal `#080706`. Charts use semantic colors with brighter dark-mode variants:

| Metric | Light theme | Dark theme |
| --- | --- | --- |
| Traffic / clicks | Orange `#C95400` | `#FF9545` |
| Keywords / impressions | Teal `#087F75` | `#4ED0B9` |
| Referring domains / CTR | Blue `#2466BD` | `#78AEFF` |
| AI visibility | Purple `#7A4DCC` | `#BA99FF` |
| Mentions / average position | Pink `#B53E78` | `#F18ABC` |

Maps use green for ranks 1–3, amber for 4–10, red for 11+ and gray for checked but unranked. Text labels and data tables accompany color. Different metrics have separate labeled axes.

## Semrush comparison and remaining scope

The comparison used Semrush's public product documentation and your screenshots, not a signed-in audit of every paid screen. Its domain overview combines geographic databases, historical metrics and comparison views; the new overview follows that source/filter/chart structure with your own available data. [Semrush domain overview](https://www.semrush.com/kb/1202-domain-overview-overview-report)

| Capability | SEO Studio now | Remaining difference |
| --- | --- | --- |
| Technical SEO | Crawls, issue prioritization, tasks, comparisons, internal links, sitemap/robots utilities and reports | Browser-rendered JavaScript crawling remains separate from server-returned HTML inspection |
| Search performance | Connected-property Google query positions, country/device filters, winners/losers, decay, CTR, brand split and landing pages | Google averages are not an independent SERP rank feed |
| Competitive research | Keyword exports, snapshot comparisons and supplied volume/difficulty/CPC | No owned keyword index, automatic competitor discovery or live market-wide coverage |
| Rank tracking | Google averages and uploaded independent rank observations | No automatic local SERP sampling, competitor monitoring or complete SERP-feature feed. [Semrush Position Tracking](https://www.semrush.com/kb/549-position-tracking-overview-manual) |
| Backlinks | Supplied-page live checks plus imported discoveries, status charts and comparisons | No discovery crawler or live backlink index; imported statuses are provider observations |
| Local SEO | NAP/LocalBusiness checks, connected Business Profile performance and imported Maps grids | No automatic Maps collection, directory distribution or review-management integration |
| Reporting | Branded snapshots, print/PDF, optional sharing, scheduling and delivery code | No drag-and-drop report builder, automatic PDF email attachment or full agency portal. [Semrush My Reports](https://www.semrush.com/kb/34-my-reports) |
| Market and AI intelligence | Existing prompt checks plus imported AI visibility/mentions | No market traffic panel, advertising database or audience-level prompt-demand dataset |

These external datasets cannot be recreated by changing charts. Uploads provide useful working workflows now without suggesting that SEO Studio has Semrush's data coverage.

## Verification and launch requirements

- 112 unit tests and 234 route/tool tests pass, including CSV validation, import permissions, tenant scoping, deduplication, sharing, settings validation and overview history semantics.
- TypeScript, ESLint, the dependency audit and production build pass. The build used a clean copy with CI-style settings and no private `.env`; the placeholder MongoDB origin generated expected connection warnings during prerendering. The final build completed with a nonfatal cache-write warning caused by low disk space; temporary build files were cleaned up afterward.
- An isolated real MongoDB run verified concurrent worker claims, idempotent snapshots, ambiguous email attempts without duplicate sends, deduplicated alerts, field/tenant isolation, share expiry/revocation, workspace transfers and removed subscriber access. Email transport was mocked; no live emails were sent.
- Browser checks used actual components and production CSS with explicitly labeled fixture data. They covered chart source/type controls, Google refresh failure retaining data, imported ranking comparisons, Maps, report snapshot creation and share/revoke controls. Narrow layouts were measured at 320px and 390px without document overflow. Earlier Search Insights checks covered six widths in both themes.
- Production-server smoke checks returned HTTP 401 for signed-out import, report and worker requests. Invalid shared links rendered the unavailable page without report content, with no-store, no-referrer and noindex headers.
- The live Semrush connection remains unavailable. Uploaded exports are the selected mode.
- The previous repository inspection found missing GitHub `APP_URL` and `CRON_SECRET` scheduler configuration. Set the canonical deployed HTTPS URL and a matching server/repository secret, then run the scheduler and confirm a due job persists its next run. The workflow now fails instead of silently skipping when required configuration is absent.
- Before production rollout, complete sign-in → verify website → crawl → save/export report on staging. Connect a real Google property and reconcile date, country and device filters. Verify one scheduled report and the configured email transport.
- Payment settlement, marketplace features and other non-SEO integrations need their own acceptance tests. Full Semrush parity and production deployment are not claimed.


---

<details>
<summary>Historical roadmap and estimates from 28 November 2026</summary>

Checked 2026-11-28 against `main` @ fb88240.

## Health check

| Check | Result |
|---|---|
| Type-check, lint | 0 errors |
| Unit tests / route tests | 104 of 104 / 161 of 161 pass |
| Live public pages, sitemap, robots.txt, llms.txt, health | All 200 |
| Protected APIs without login | 401 |
| Scheduled jobs | **Not running.** GitHub `CRON_SECRET` secret and `APP_URL` variable are missing. The workflow still shows "success" because it only skips. |
| Logged-in screens, real Google/AI/Meta/Razorpay calls | **Not checked** (no login or live credentials used) |

Status: **Ready** = built and passes checks, not yet verified in a browser. **Needs setup** = built, waits on a key or account. 

## 1. What we have

### Site audit and technical SEO
| Feature | Status |
|---|---|
| Crawler (robots.txt aware, private-address protection, page cap, crawl history) | Ready |
| Checks: titles, descriptions (incl. duplicates), headings, alt text, canonicals, hreflang, broken and redirecting internal links, deep and unlinked pages, HTTPS, mixed content, noindex, URL format, JSON-LD, Open Graph, thin content | Ready |
| Audit overview: health score, errors/warnings/notices, themed scores, page breakdown, top issues, trend | Ready (new) |
| Issues, tasks, prioritised fixes, action plan, fix impact | Ready |
| Traffic and ranking diagnosis | Ready |
| PageSpeed / Core Web Vitals | Ready (scheduled runs need scheduler) |
| Redirect manager and checker, hreflang builder, schema generator | Ready |
| SEO checker for any URL, Rank-a-page optimiser, internal link suggestions | Ready |

### Keywords and content
| Feature | Status |
|---|---|
| Keyword ideas and questions (Google autocomplete) | Ready |
| Keyword positions, quick wins, cannibalization (Search Console) | Needs Search Console connected |
| Keyword strategy: search intent, clustering, page matching, content gaps, CSV | Needs Search Console data |
| Keyword import/export | Ready |
| AI Studio: titles, meta descriptions, keyword ideas, content optimisation, content brief, E-E-A-T audit, schema suggestion, audit and report summaries | Needs Gemini key |
| In-app assistant | Needs Gemini key |

### Google integrations
| Feature | Status |
|---|---|
| Search Console reports (query, page, country, device, date), sitemap submit, URL inspection | Needs Google connection |
| Google Analytics 4 reports | Needs Google connection |
| Business Profile, Merchant Center | Needs a matching Google account |

### AI search
| Feature | Status |
|---|---|
| AI readiness scores (GEO, AEO, LLMO, E-E-A-T), AI crawler access | Ready |
| Mention and citation check, competitor share of voice, prompts, history | Needs a key per engine; Gemini is the only one set locally. Never tested against live APIs |

### WordPress, reports, account
| Feature | Status |
|---|---|
| WordPress plugin, metadata and content sync, sitemap control | Needs a WordPress site |
| Report page, CSV export, print to PDF | Ready |
| Teams, roles, invitations, MFA, data export, account deletion, notifications, workspace search | Ready |

Influencer marketplace is also built (payments and Instagram need live accounts). It is not an SEO feature.

## 2. What we can add

Effort: S = about a day or less, M = a few days, L = a week or more. These are rough estimates.

### A. Free, code only
| # | Feature | Effort |
|---|---|---|
| A1 | Broken **external** link checker | S |
| A2 | XML sitemap validator and coverage check (in sitemap vs crawled vs indexed) | M |
| A3 | XML sitemap generator | S |
| A4 | robots.txt tester and generator | S |
| A5 | Google result and social share preview | S |
| A6 | Structured data validator | M |
| A7 | Image SEO audit (size, format, dimensions, lazy loading) | M |
| A8 | Security headers check | S |
| A9 | Readability and keyword usage analysis | S |
| A10 | Duplicate and near-duplicate content detection (within own site) | M |
| A11 | Compare two crawls (new, fixed, returned issues) | M |
| A12 | Bulk URL status checker | S |
| A13 | Server log file analysis (search and AI bot visits) | M |
| A14 | Orphan page report (sitemap + Search Console vs crawl) | S |
| A15 | IndexNow submission (Bing and others, not Google) | S |
| A16 | JavaScript rendering audit (needs a headless browser service, may cost) | L |

### B. Free, using Google data
| # | Feature | Effort |
|---|---|---|
| B1 | Position tracking dashboard: visibility trend, top 3/10/20 distribution, winners and losers | M |
| B2 | Country and device filters for tracked positions (restores the removed device option) | S |
| B3 | Content decay report | S |
| B4 | Low click-through opportunities | S |
| B5 | Brand vs non-brand traffic split | S |
| B6 | Organic landing page report (Search Console + GA4) | M |
| B7 | Chrome UX Report field data history | S |
| B8 | Review list and replies (Business Profile API access approval needed) | M |
| B9 | NAP consistency and LocalBusiness checks | S |

### C. Reporting and automation
| # | Feature | Effort |
|---|---|---|
| C1 | Email alerts: critical issues, ranking drops, site down | M |
| C2 | Scheduled weekly/monthly email reports | M |
| C3 | Shareable read-only report links | M |
| C4 | White-label PDF for agencies | M |
| C5 | Keyword lists manager with tags and notes | S |

C1 and C2 need the scheduler fixed first.

### D. AI (uses your AI keys, billed per use)
| # | Feature | Effort |
|---|---|---|
| D1 | Brand sentiment in AI answers | S |
| D2 | Brand narrative themes | M |
| D3 | Prompt suggestions for tracking | S |
| D4 | Scheduled prompt tracking | M |
| D5 | Full content writer and editor with SEO score | L |
| D6 | One-click AI fix suggestions per audit issue | M |
| D7 | Topic cluster content planner and calendar | M |

### E. Free outside sources (access terms to be confirmed before building)
| # | Source | Would add |
|---|---|---|
| E1 | Bing Webmaster Tools API | Inbound links to the user's own site, Bing keyword data |
| E2 | Google Ads Keyword Planner API | Search volume, CPC, ad competition (needs developer token approval; usage rules apply) |
| E3 | Common Crawl web graph | Rough referring domains; heavy to process |
| E4 | YouTube Data API | Video keyword and channel SEO |

### F. Only with a paid data provider
Competitor traffic and keywords, keyword gap, backlink analytics, audit, gap and history, anchor text, keyword difficulty, live Google rankings by city and device, competitor rank tracking, SERP features, local rank map, large keyword database, trends at scale, market and traffic analytics.

Semrush is ruled out by your decision. DataForSEO or SerpApi are the options if you want these later.

### Not SEO
Social media scheduling and paid ads tools. Add only if you want to widen the product.

## 3. Suggested order
1. Fix the scheduler.
2. Check logged-in screens and fix the dashboard design.
3. B1 to B5 (biggest visible gain from data you already collect).
4. A1 to A6 and A11.
5. C1 to C3.
6. D1, D3, D6.
7. E1 and E2 after confirming access.

## Corrections to the earlier audit report
`QA-AUDIT-REPORT.md` says search intent and keyword clustering are not implemented. That is wrong: both exist in the keyword strategy, based on Search Console data.

## Cleanup
Your local `.env` still has `SEMRUSH_API_KEY`, `DATAFORSEO_LOGIN` and `DATAFORSEO_PASSWORD`. The code uses none of them.

</details>
