# SEO Studio agent plugin

This package connects ChatGPT and Codex to SEO Studio's hosted MCP server. Claude uses the same server as a custom connector, configured at `https://claude.ai/customize/connectors`.

The package is a draft for public review. A public ChatGPT install link requires upload, OAuth testing, domain verification, review, approval, and publication in the OpenAI Plugins dashboard. Once published, set `NEXT_PUBLIC_CHATGPT_PLUGIN_URL` to the actual listing URL. A Claude directory link similarly requires Anthropic publication; set `NEXT_PUBLIC_CLAUDE_DIRECTORY_URL` only after that listing exists.

To upload, zip the contents of this directory with `plugin.json` and `mcp.json` at the ZIP root. Do not include this README in the ZIP. Complete reviewer identity, test account, and domain verification in the platform dashboard. Keep credentials outside the package.
