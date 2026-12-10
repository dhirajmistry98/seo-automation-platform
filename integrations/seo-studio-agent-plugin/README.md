# SEO Studio

Use SEO Studio in ChatGPT, Codex, or Claude to understand your own search performance and decide what to improve next. The package includes one SEO Studio MCP app and twelve guided skills: AI prompt research, AI visibility audit, competitive landscape, competitor analysis, keyword clustering, keyword research, link prospecting, local SEO, SEO audit, SEO coach, SEO project setup, and SEO report.

## Guided workflows

- **SEO audit** — prioritize measured fixes on actual pages.
- **SEO coach** — explain a site's data and the next steps in plain language.
- **Keyword research** — find opportunities from search queries and clearly labeled ideas.
- **Keyword clustering** — group returned queries into page topics.
- **Competitive landscape** — map competing search domains and shared topics.
- **Competitor analysis** — compare one named competitor using available evidence.
- **Link prospecting** — qualify possible prospects from saved backlink and search evidence, and draft outreach when asked.
- **Local SEO** — review listings, Business Profile, and reviews.
- **AI visibility audit** — distinguish technical readiness from observed AI answers.
- **AI prompt research** — propose questions and examine saved answer checks.
- **SEO project setup** — prepare website, goal, market, competitor, and data-source context; review existing ranking evidence and direct users to the app for tracking changes.
- **SEO report** — turn research into a concise report and action plan.

## Connect and use

Install the public plugin listing to receive all twelve skills, connect its SEO Studio MCP app, and sign in to your SEO Studio account when prompted. Your account must have access to at least one website. Ask which pages need attention, what search queries are close to page one, or what your saved AI visibility checks show. The agent will use the available reports and explain when data is missing or old. A private custom MCP connection exposes the app tools and prompts but does not install the skill package.

## Data and limits

The connector sends the selected website domain and tool inputs to SEO Studio at `https://seostudio.vercel.app/api/mcp`. SEO Studio returns only websites and reports your account can access. Some tools request fresh Google, Bing, or public-page data; competitor discovery also saves a dated report to your SEO Studio workspace. The app can update saved project context, keywords and rank-tracker settings, or queue audits after explicit confirmation. It cannot edit website pages or publish reports. Paid provider lookups require confirmation and may incur charges. See [support](https://seostudio.vercel.app/doc#support), the [privacy policy](https://seostudio.vercel.app/privacy), and the [terms](https://seostudio.vercel.app/terms). This package is proprietary; see [LICENSE](./LICENSE).
