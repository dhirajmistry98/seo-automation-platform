# SEO Studio plugin

14 skills (12 SEO workflows, setup and deslop) plus the SEO Studio MCP connection (read-only).

- **Claude Code:** add this folder as a plugin. `.mcp.json` connects `https://seostudio.vercel.app/api/mcp`; approve the sign-in screen.
- **Claude on the web or desktop:** upload a skill zip under Customize > Skills, and add the connector from https://seostudio.vercel.app/mcp.
- **Codex:** install the plugin zip, then add the connector (Codex does not read `.mcp.json` from this plugin).

Skills work without the connector using public research and uploaded exports. They never invent metrics.


## Install from the marketplace

```text
/plugin marketplace add dhirajmistry98/seo-automation-platform
/plugin install seo-studio@seo-studio
```

Codex CLI: `codex plugin marketplace add dhirajmistry98/seo-automation-platform`, then `codex plugin add seo-studio@seo-studio`.
