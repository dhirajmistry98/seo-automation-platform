import { AGENT_TOOLS } from "@/lib/agent/tool-defs";
import { REVIEW_PROMPT } from "./review";
import { AGENT_WRITE_TOOL_NAMES, CATALOG_TOOLS, WRITE_TOOLS as CATALOG_WRITE_TOOLS } from "./catalog-definitions";

export const MCP_NAME = "SEO Studio";
export const CHATGPT_PLUGINS_URL = "https://chatgpt.com/plugins";

/** Opens claude.ai's "Add custom connector" dialog with the name and address filled in. The user still confirms. */
export function claudeAddLink(mcpUrl: string) {
  const query = new URLSearchParams({ modal: "add-custom-connector", connectorName: MCP_NAME, connectorUrl: mcpUrl });
  return `https://claude.ai/customize/connectors?${query}`;
}

export type Listings = { chatgpt?: string; claude?: string };
/** The SEO Studio plugin page in ChatGPT. An env value overrides it, for example after a new listing. */
export const CHATGPT_PLUGIN_URL = "https://chatgpt.com/plugins/plugin_asdk_app_6b199e71854c8191b2ceba8f60901596";

/** Published listings. ChatGPT has a plugin page; Claude stays on the custom connector until Anthropic lists it. */
export const listings = (): Listings => ({ chatgpt: process.env.NEXT_PUBLIC_CHATGPT_PLUGIN_URL || CHATGPT_PLUGIN_URL, claude: process.env.NEXT_PUBLIC_CLAUDE_DIRECTORY_URL || undefined });

const siteOf = (mcpUrl: string) => mcpUrl.replace(/\/api\/mcp$/, "");

/** Text to paste into an AI agent so it connects SEO Studio on the user's behalf. Contains no secrets. */
export function setupPrompt(mcpUrl: string, links: Listings = {}) {
  const site = siteOf(mcpUrl);
  const chatgpt = links.chatgpt
    ? `1. Open the [SEO Studio plugin for ChatGPT](${links.chatgpt}) and select **Install plugin**.\n2. Sign in to SEO Studio and approve the connection.`
    : `1. Open [ChatGPT Plugins](${CHATGPT_PLUGINS_URL}), select **+**, then **Add custom MCP server**. Name it SEO Studio, paste ${mcpUrl} as the public HTTPS endpoint, and choose OAuth. This option depends on your ChatGPT plan and workspace permissions.\n2. Sign in to SEO Studio and approve the connection.`;
  const claude = links.claude
    ? `open the [SEO Studio connector](${links.claude}) in Claude's directory and select **Connect**`
    : `open [Claude Connectors](${claudeAddLink(mcpUrl)}), choose **+ Add → Add custom connector** if the form is not already open, paste ${mcpUrl} if needed, select OAuth, and confirm`;
  return `Set up SEO Studio in this agent. Do what you can; guide me through anything that needs my input.

## 1. Check this agent

- Identify this agent and its version. Ask only if you cannot tell.
- Check for an existing SEO Studio connection. Preserve other integrations and avoid duplicates.

## 2. If this is ChatGPT

If I pasted this into a regular ChatGPT conversation (web or desktop app), you cannot install SEO Studio from here. Don't run commands or edit files. Instead, give me these steps and stop:

${chatgpt}
3. Start a new chat, select SEO Studio from the **+** menu, and send: "Use SEO Studio to list my websites."

## 3. Connect the server

SEO Studio is a remote MCP server (HTTP): \`${mcpUrl}\`. Use the name \`seo-studio\`.

- **Claude on the web or desktop app:** you cannot add connectors from this chat, so don't run commands. Tell me to ${claude}. Then I approve access on the SEO Studio screen.
- **Claude Code:** run \`claude mcp add --transport http --scope user seo-studio ${mcpUrl}\`. Check the installed version's help first.
- **Cursor, VS Code, Gemini CLI and other agents:** check the agent's current documentation for adding a remote HTTP MCP server, then add the same address.
- **Plugin with skills (recommended where supported):** Claude Code: \`/plugin marketplace add dhirajmistry98/seo-automation-platform\` then \`/plugin install seo-studio@seo-studio\`. Codex CLI: \`codex plugin marketplace add dhirajmistry98/seo-automation-platform\`, \`codex plugin add seo-studio@seo-studio\`, then \`codex mcp login seo-studio\`. Check the installed version's help first.
- The direct MCP connector provides guided prompts. The installable SEO Studio plugin also includes workflow skills. If this client does not show them, use the connected tools with plain-language requests.

## 4. Sign in

- Prefer OAuth and let me approve login in my browser.
- If this client cannot use OAuth, send me to ${site}/dashboard/integrations, then **Developer tools**, to create an access key. Have me enter it in the client's secret settings or environment, never in chat or a repository.

## 5. Reload and verify

- Use the agent's native reload flow. Prefer automatic discovery or an in-place reload; restart only if needed to load the new tools.
- Once the tools load in this session, run list_websites and get_full_seo_review on one site. Both are free reads. If a reload needs my action, give the instructions rather than repeatedly retrying unavailable tools.
- Track installation, sign-in and verification separately. A connected server is not proof that this session can use its tools. Never claim verification before the reads succeed.
- If list_websites returns nothing, tell me to add and verify my website at ${site}/dashboard/websites. You cannot create it.
- Do not run paid or long checks during installation.

## 6. Finish with a short handoff

Keep progress updates brief. The final reply must be **140 words or fewer** and follow this template:

**Status**
[Briefly say what succeeded or what blocked setup.]

**Next**

1. \`[Give the native reload command or UI action for this agent, only if needed.]\` Then say "Check that SEO Studio is connected." Approve sign-in if prompted.
2. Try one of these:
   - \`[SEO audit prompt]\` **(recommended)**: the 1 or 2 fixes most likely to bring more traffic.
   - \`[Keyword research prompt]\`: topics worth writing about, from your own search data.
   - \`[Competitor analysis prompt]\`: who really competes with you, with evidence links.
   - \`[SEO coach prompt]\`: learn how to start with SEO using your own site.

Adapt the template to the actual result:

- If I must add the connector by hand, replace step 1 with those clicks.
- If setup failed, name the blocker and replace reload with the fix. If fully verified, say it is ready and omit reload.
- Invoke each MCP prompt the way this agent does (its prompt picker, a slash command such as \`/mcp__seo-studio__seo_audit\` in Claude Code, or a plain-language request). Use the discovered prompt names; do not invent aliases.
- Keep tool names in your checks, not the final reply. Omit versions, paths, connection details, other integrations and cleanup commands unless they explain the blocker or I ask. Do not add more sections or a verification checklist.`;
}

const domainOf = (domain: string) => domain || "my website (ask me which one, using list_websites)";
const DATA_RULES = "Use only the data the tools return, say how old it is, list anything missing, and never invent search volume, backlinks or traffic.";

/** Slash-command style prompts. Each one only uses tools that exist on the server. */
export const MCP_PROMPTS = [
  { name: "full_seo_review", title: "Full SEO review", description: "Read all saved SEO data for a website first, then advise.", text: REVIEW_PROMPT },
  { name: "seo_coach", title: "SEO coach", description: "Learn how to start with SEO, using your own site's data.", text: (domain: string) => `Act as a friendly SEO coach for ${domainOf(domain)}. Call get_full_seo_review, then explain in plain words what is working, what is not, and the first three things I should learn and do. Keep it simple. ${DATA_RULES}` },
  { name: "seo_audit", title: "SEO audit: what to do first", description: "Prioritize one or two fixes using actual audit evidence.", text: (domain: string) => `Audit ${domainOf(domain)}. Call get_live_seo_data and get_full_seo_review, read any remaining issues with get_site_data, then name 1 or 2 supported fixes with the exact pages and changes. ${DATA_RULES}` },
  { name: "keyword_research", title: "Keyword research", description: "Find topics worth writing about.", text: (domain: string) => `Find topics worth writing about for ${domainOf(domain)}. Call get_keyword_opportunities and suggest_keyword_ideas, group the ideas by topic, and rank them by how close they are to page one. ${DATA_RULES}` },
  { name: "competitor_analysis", title: "Competitor analysis", description: "Compare one competitor with saved search evidence.", text: (domain: string) => `Compare one competitor with ${domainOf(domain)}. Call get_full_seo_review and read competitors and research_imports with get_site_data. Use discover_competitors only if I ask for a fresh search; it saves a dated report. Show evidence links and avoid unsupported traffic estimates. ${DATA_RULES}` },
  { name: "keyword_clustering", title: "Keyword clustering", description: "Group returned queries into page topics.", text: (domain: string) => `For ${domainOf(domain)}, call get_full_seo_review and page through search_queries, keyword_lists, and pages with get_site_data. Group the returned phrases by topic and likely intent, mapping each cluster to a suitable page or a proposed new page. Mark intent as an inference. ${DATA_RULES}` },
  { name: "competitive_landscape", title: "Competitive landscape", description: "Map saved competitors and shared search topics.", text: (domain: string) => `For ${domainOf(domain)}, call get_full_seo_review and read competitors, search_queries, and research_imports with get_site_data. Use discover_competitors if I request a fresh live comparison; it saves a dated report. Separate business rivals from domains appearing in the same search results. ${DATA_RULES}` },
  { name: "backlink_review", title: "Backlink review", description: "Review saved backlink checks and uploaded exports.", text: (domain: string) => `For ${domainOf(domain)}, call get_backlink_report and get_full_seo_review. Read additional backlinks and research_imports pages with get_site_data. Identify the source and date of each dataset; do not claim it is a complete live link index. ${DATA_RULES}` },
  { name: "local_seo", title: "Local SEO review", description: "Review saved listings, Business Profile, and reviews.", text: (domain: string) => `For ${domainOf(domain)}, call get_full_seo_review and read local_listings, business_profile, business_profile_reviews, and business_profile_review_items with get_site_data when available. Give a short plan based on actual locations, dates, and review themes. Do not claim live Maps rankings. ${DATA_RULES}` },
  { name: "ai_visibility_audit", title: "AI visibility audit", description: "Separate AI readiness from observed answers.", text: (domain: string) => `For ${domainOf(domain)}, call get_full_seo_review and read ai_readiness, ai_engine_results, and ai_answers with get_site_data. Separate technical GEO/AEO/LLMO readiness from observed model answers and citations. Give dates, engines, and missing evidence. ${DATA_RULES}` },
  { name: "ai_prompt_research", title: "AI prompt research", description: "Find questions to test and review saved AI answers.", text: (domain: string) => `For ${domainOf(domain)}, call get_full_seo_review and read ai_engine_results, ai_answers, and search_queries with get_site_data. Suggest customer questions from returned topics and label them untested until an AI visibility check exists. ${DATA_RULES}` },
  { name: "rank_tracking_review", title: "Rank tracking review", description: "Explain saved positions and movements.", text: (domain: string) => `For ${domainOf(domain)}, call get_full_seo_review and read position_tracking, search_queries, and research_imports with get_site_data. Compare only matching markets, devices, and periods. Search Console average position is not a fixed daily rank. ${DATA_RULES}` },
  { name: "seo_report", title: "SEO report", description: "Summarize a site's evidence in a client-ready report.", text: (domain: string) => `For ${domainOf(domain)}, call get_live_seo_data and get_full_seo_review, then read needed areas with get_site_data. Write a concise verdict, evidence table with dates, and prioritized actions. If this client can create an HTML file, use inline CSS and no external requests. The MCP server cannot save generated HTML into SEO Studio; do not claim it did. ${DATA_RULES}` },
] as const;

/** One line per tool for the public page. `write` means it saves something. A test keeps this in step with the server. */
export const MCP_TOOL_SUMMARY: Array<[string, string, "read" | "write"]> = [
  ["get_live_seo_data", "Live Google Search Console, Analytics and Bing figures", "read"],
  ["get_full_seo_review", "Everything saved for a website, what is missing and how old it is", "read"],
  ["get_site_data", "Every row of one saved data area, page by page", "read"],
  ["run_graded_report", "Check up to 10 live pages and grade them", "read"],
  ["list_websites", "The websites your account can read", "read"],
  ["get_site_snapshot", "Latest audit summary, search data and crawled pages", "read"],
  ["get_keyword_opportunities", "Quick wins and content gaps from your own search data", "read"],
  ["get_saved_research_imports", "Uploaded keyword, ranking, backlink and trend files", "read"],
  ["suggest_keyword_ideas", "Google Autocomplete ideas with your Search Console numbers", "read"],
  ["search_site_knowledge", "Search your saved site knowledge", "read"],
  ["get_backlink_report", "Saved backlink checks and uploaded exports", "read"],
  ["discover_competitors", "Find competitors in live Google results and save a dated report", "write"],
  ...AGENT_TOOLS.map((tool) => [tool.name, tool.description.split(". ")[0] + ".", AGENT_WRITE_TOOL_NAMES.includes(tool.name) ? "write" : "read"] as [string, string, "read" | "write"]),
  ...CATALOG_TOOLS.map((tool) => [tool.name, tool.description, CATALOG_WRITE_TOOLS.has(tool.name) ? "write" : "read"] as [string, string, "read" | "write"]),
];

/** The skills in the downloadable plugin (plugins/seo-studio/skills). A test keeps this in step with the folders. */
export const PLUGIN_SKILLS: Array<[string, string]> = [
  ["ai-prompt-research", "Find the questions people ask about a market and which sites AI answers cite."],
  ["ai-visibility-audit", "Audit how a brand shows up in AI answers and what to change."],
  ["competitive-landscape", "Map market leaders, winning content themes and strategic gaps."],
  ["competitor-analysis", "Analyse one competitor's organic footprint, content and gaps."],
  ["keyword-clustering", "Cluster keywords by intent and map them to existing or new pages."],
  ["keyword-research", "Discover and prioritise keyword opportunities from your own data."],
  ["link-prospecting", "Find link prospects and draft outreach."],
  ["local-seo", "Audit a Google Business Profile and local competitors."],
  ["seo-audit", "Audit technical and on-page SEO and report the few fixes that matter."],
  ["seo-coach", "A friendly coach that explains workflows and recommends next steps."],
  ["seo-project-setup", "Interview you about the website and save its goals and context."],
  ["seo-report", "Create a branded, standalone SEO report."],
];

export const PLUGIN_DOWNLOAD = "/downloads/seo-studio-plugin.zip";
export const skillDownload = (name: string) => `/downloads/skills/${name}.zip`;

export const PLUGIN_REPO = "dhirajmistry98/seo-automation-platform";

/** Install and update commands per agent. Shown on /doc. Commands for Codex, Hermes and the skills CLI follow those tools' documented syntax and are not tested here. */
export const AGENT_COMMANDS = {
  claudeInstall: `/plugin marketplace add ${PLUGIN_REPO}\n/plugin install seo-studio@seo-studio`,
  claudeUpdate: `/plugin marketplace update seo-studio\n/plugin update seo-studio@seo-studio\n/reload-plugins`,
  codexInstall: `codex plugin marketplace add ${PLUGIN_REPO}\ncodex plugin add seo-studio@seo-studio\ncodex mcp login seo-studio`,
  codexUpdate: `codex plugin marketplace upgrade seo-studio`,
  hermesInstall: `hermes skills install ${PLUGIN_REPO}/plugins/seo-studio/skills/seo-coach`,
  hermesUpdate: `hermes skills check\nhermes skills update seo-coach`,
  skillsInstall: `npx skills add https://github.com/${PLUGIN_REPO}/tree/main/plugins/seo-studio/skills`,
  skillsUpdate: `npx skills list\nnpx skills update seo-coach seo-audit`,
} as const;

export const CHECK_PROMPT = "Use SEO Studio to list my websites and run get_full_seo_review on one of them. Do not run anything else.";

export function updatePrompt(mcpUrl: string) {
  return `Update my SEO Studio skills in this agent. Keep my connection and my own edits.

## 1. Find out how SEO Studio was installed

- Identify this agent and its version.
- Check whether SEO Studio came from a plugin marketplace, a skills tool, an uploaded skill zip, or only an MCP connection (${mcpUrl}). An MCP connection alone has no skill files to update.

## 2. Update using the method that matches

- **Claude Code plugin:** ${AGENT_COMMANDS.claudeUpdate.replaceAll("\n", "; ")}
- **Codex plugin:** ${AGENT_COMMANDS.codexUpdate}. Then reload or restart Codex.
- **Skills tool:** ${AGENT_COMMANDS.skillsUpdate.replaceAll("\n", "; ")}. Use the skill names I actually installed.
- **Uploaded zips (Claude on the web):** tell me to download the new zips from ${siteOf(mcpUrl)}/mcp#skills and upload them under Customize > Skills. Do not replace files yourself.
- **ChatGPT:** if I use the plugin, tell me to start a new chat. If I use a custom connection, tell me to open its details, select Refresh, then start a new chat.

## 3. Be careful

- Back up or warn me before replacing a skill I edited. Never discard my edits without asking.
- Do not change MCP connection settings, sign-in or other integrations.

## 4. Verify and finish

- Start a new session if the agent needs one to load updated skills.
- Confirm you can find the skill seo-coach. Then run list_websites. Both are free.
- Reply in 100 words or fewer: what was updated, what I must do myself, and one thing to try next.`;
}
