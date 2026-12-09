# SEO Studio MCP tools

These are the tools the SEO Studio MCP server (`seo-studio`) exposes. Discover the connected schemas before calling; never assume arguments.

- `get_live_seo_data`: Live Google Search Console, Analytics and Bing figures
- `get_full_seo_review`: Everything saved for a website, what is missing and how old it is
- `get_site_data`: Every row of one saved data area, page by page
- `run_graded_report`: Check up to 10 live pages and grade them
- `list_websites`: The websites your account can read
- `get_site_snapshot`: Latest audit summary, search data and crawled pages
- `get_keyword_opportunities`: Quick wins and content gaps from your own search data
- `get_saved_research_imports`: Uploaded keyword, ranking, backlink and trend files
- `suggest_keyword_ideas`: Google Autocomplete ideas with your Search Console numbers
- `search_site_knowledge`: Search your saved site knowledge
- `get_backlink_report`: Saved backlink checks and uploaded exports
- `discover_competitors`: Find competitors in live Google results and save a dated report

## Limits
- Read-only for the user's website data. Only `discover_competitors` writes: it saves a dated report.
- Not provided: search volume, keyword difficulty, a backlink index, competitor traffic, live rank tracking, or any change to the user's site.
- For those, use the user's uploaded exports (the backlink and keyword import tools in SEO Studio) and label the source and date. Never invent figures.
