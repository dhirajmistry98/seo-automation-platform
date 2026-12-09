import { REVIEW_PROMPT } from "./review";

export const MCP_NAME = "SEO Studio";

/** Opens claude.ai's "Add custom connector" dialog with the name and address filled in. The user still confirms. */
export function claudeAddLink(mcpUrl: string) {
  const query = new URLSearchParams({ modal: "add-custom-connector", connectorName: MCP_NAME, connectorUrl: mcpUrl });
  return `https://claude.ai/customize/connectors?${query}`;
}

/** Text to paste into an AI agent so it connects SEO Studio on the user's behalf. Contains no secrets. */
export function setupPrompt(mcpUrl: string) {
  return `Connect the SEO Studio MCP server (remote, HTTP) to this app.
Server name: seo-studio
Server URL: ${mcpUrl}
Sign-in: use OAuth if this app supports it, and tell me to approve the access screen in my browser. If it only supports access keys, tell me to create one on the SEO Studio Integrations page, and never ask me to paste it into this chat.
For Claude Code the command is: claude mcp add --transport http --scope user seo-studio ${mcpUrl}
Afterwards, check that the tools list_websites and get_full_seo_review appear, then run list_websites and tell me which websites I can use.`;
}

const domainOf = (domain: string) => domain || "my website (ask me which one, using list_websites)";
const DATA_RULES = "Use only the data the tools return, say how old it is, list anything missing, and never invent search volume, backlinks or traffic.";

/** Slash-command style prompts. Each one only uses tools that exist on the server. */
export const MCP_PROMPTS = [
  { name: "full_seo_review", title: "Full SEO review", description: "Read all saved SEO data for a website first, then advise.", text: REVIEW_PROMPT },
  { name: "seo_coach", title: "SEO coach", description: "Learn how to start with SEO, using your own site's data.", text: (domain: string) => `Act as a friendly SEO coach for ${domainOf(domain)}. Call get_full_seo_review, then explain in plain words what is working, what is not, and the first three things I should learn and do. Keep it simple. ${DATA_RULES}` },
  { name: "seo_audit", title: "SEO audit: what to do first", description: "The one or two things that will drive the most traffic.", text: (domain: string) => `Audit ${domainOf(domain)}. Call get_live_seo_data and get_full_seo_review, then name the 1 or 2 fixes most likely to bring more traffic, with the exact pages and the change to make on each. ${DATA_RULES}` },
  { name: "keyword_research", title: "Keyword research", description: "Find topics worth writing about.", text: (domain: string) => `Find topics worth writing about for ${domainOf(domain)}. Call get_keyword_opportunities and suggest_keyword_ideas, group the ideas by topic, and rank them by how close they are to page one. ${DATA_RULES}` },
  { name: "competitor_analysis", title: "Competitor analysis", description: "Understand a competitor's strategy.", text: (domain: string) => `Find the real competitors of ${domainOf(domain)} with discover_competitors, then compare them with my own data. Show the evidence links and what I could learn from each. ${DATA_RULES}` },
] as const;

/** One line per tool for the public page. A test keeps this in step with the server. */
export const MCP_TOOL_SUMMARY: Array<[string, string]> = [
  ["get_live_seo_data", "Live Google Search Console, Analytics and Bing figures"],
  ["get_full_seo_review", "Everything saved for a website, what is missing and how old it is"],
  ["get_site_data", "Every row of one saved data area, page by page"],
  ["run_graded_report", "Check up to 10 live pages and grade them"],
  ["list_websites", "The websites your account can read"],
  ["get_site_snapshot", "Latest audit summary, search data and crawled pages"],
  ["get_keyword_opportunities", "Quick wins and content gaps from your own search data"],
  ["get_saved_research_imports", "Uploaded keyword, ranking, backlink and trend files"],
  ["suggest_keyword_ideas", "Google Autocomplete ideas with your Search Console numbers"],
  ["search_site_knowledge", "Search your saved site knowledge"],
  ["get_backlink_report", "Saved backlink checks and uploaded exports"],
  ["discover_competitors", "Competing sites found in live Google results"],
];
