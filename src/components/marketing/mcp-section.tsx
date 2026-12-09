import { ClientChips, McpTerminal } from "@/components/marketing/mcp-parts";
import { McpQuickAdd } from "@/components/workspace/mcp-quick-add";

const SHOWN: Array<[string, string]> = [["seo-coach", "Learn how to start with SEO."], ["seo-audit", "What 1-2 things will drive more traffic?"], ["keyword-research", "Find topics worth writing about."], ["competitor-analysis", "Understand your competitor’s strategy."]];

/** Home page block that shows how to use SEO Studio inside an AI app. The terminal is a labelled example, not live data. */
export function McpSection() {
  const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ?? "";
  return <section className="home-mcp" aria-labelledby="home-mcp-title" id="mcp">
    <div className="mx-auto max-w-7xl px-5 sm:px-8 home-mcp-grid">
      <div>
        <h2 id="home-mcp-title">Get superpowers with the MCP</h2>
        <dl className="home-mcp-prompts">{SHOWN.map(([name, text]) => <div key={name}><dt><code>/{name}</code></dt><dd>{text}</dd></div>)}</dl>
        <ClientChips />
        <McpQuickAdd url={base ? `${base}/api/mcp` : ""} />
      </div>
      <McpTerminal />
    </div>
  </section>;
}
