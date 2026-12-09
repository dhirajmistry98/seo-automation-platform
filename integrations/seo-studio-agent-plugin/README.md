# SEO Studio

Use SEO Studio in ChatGPT, Codex, or Claude to understand your own search performance and decide what to improve next. The plugin includes twelve guided workflows for SEO audits, keyword research, competitor analysis, backlink review, local SEO, AI visibility, rankings, coaching, and reports.

## Guided workflows

- **SEO audit** — prioritize measured fixes on actual pages.
- **SEO coach** — explain a site's data and the next steps in plain language.
- **Keyword research** — find opportunities from search queries and clearly labeled ideas.
- **Keyword clustering** — group returned queries into page topics.
- **Competitive landscape** — map competing search domains and shared topics.
- **Competitor analysis** — compare one named competitor using available evidence.
- **Backlink review** — inspect saved links and uploaded exports.
- **Local SEO** — review listings, Business Profile, and reviews.
- **AI visibility audit** — distinguish technical readiness from observed AI answers.
- **AI prompt research** — propose questions and examine saved answer checks.
- **Rank tracking review** — explain saved positions and comparable movements.
- **SEO report** — turn research into a concise report and action plan.

## Connect and use

Install the plugin, connect its SEO Studio MCP server, and sign in to your SEO Studio account when prompted. Your account must have access to at least one website. Ask which pages need attention, what search queries are close to page one, or what your saved AI visibility checks show. The agent will use the available reports and explain when data is missing or old.

## Data and limits

The connector sends the selected website domain and tool inputs to SEO Studio at `https://seostudio.vercel.app/api/mcp`. SEO Studio returns only websites and reports your account can access. Some tools request fresh Google, Bing, or public-page data; competitor discovery also saves a dated report to your SEO Studio workspace. The connector cannot edit your website or save generated HTML reports. See [support](https://seostudio.vercel.app/doc#support), the [privacy policy](https://seostudio.vercel.app/privacy), and the [terms](https://seostudio.vercel.app/terms). This package is proprietary; see [LICENSE](./LICENSE).
