# SEO Studio

Use SEO Studio in ChatGPT, Codex, or Claude to understand your own search performance and decide what to improve next. The plugin includes twelve guided workflows for SEO audits, keyword research, competitor analysis, backlink review, local SEO, AI visibility, rankings, coaching, and reports.

## Connect and use

Install the plugin, connect its SEO Studio MCP server, and sign in to your SEO Studio account when prompted. Your account must have access to at least one website. Ask which pages need attention, what search queries are close to page one, or what your saved AI visibility checks show. The agent will use the available reports and explain when data is missing or old.

## Data and limits

The connector sends the selected website domain and tool inputs to SEO Studio at `https://seostudio.vercel.app/api/mcp`. SEO Studio returns only websites and reports your account can access. Some tools request fresh Google, Bing, or public-page data; competitor discovery also saves a dated report to your SEO Studio workspace. The connector cannot edit your website or save generated HTML reports. See [support](https://seostudio.vercel.app/support), the [privacy policy](https://seostudio.vercel.app/privacy), and the [terms](https://seostudio.vercel.app/terms). This package is proprietary; see [LICENSE](./LICENSE).
