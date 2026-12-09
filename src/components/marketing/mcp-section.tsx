import { ClientChips, McpTerminal } from "@/components/marketing/mcp-parts";
import { McpQuickAdd } from "@/components/workspace/mcp-quick-add";
import { MCP_PROMPTS } from "@/lib/mcp/setup";

const SHOWN = ["seo_coach", "seo_audit", "keyword_research", "competitor_analysis"];

/** Home page block that shows how to use SEO Studio inside an AI app. The terminal is a labelled example, not live data. */
export function McpSection() {
  const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ?? "";
  const prompts = SHOWN.flatMap((name) => MCP_PROMPTS.filter((prompt) => prompt.name === name));
  return <section className="home-mcp" aria-labelledby="home-mcp-title" id="mcp">
    <div className="mx-auto max-w-7xl px-5 sm:px-8 home-mcp-grid">
      <div>
        <h2 id="home-mcp-title">Get superpowers with the MCP</h2>
        <dl className="home-mcp-prompts">{prompts.map((prompt) => <div key={prompt.name}><dt><code>/{prompt.name.replaceAll("_", "-")}</code></dt><dd>{prompt.description}</dd></div>)}</dl>
        <ClientChips />
        <McpQuickAdd url={base ? `${base}/api/mcp` : ""} />
      </div>
      <McpTerminal />
    </div>
  </section>;
}
