import Image from "next/image";
import { McpQuickAdd } from "@/components/workspace/mcp-quick-add";
import { MCP_PROMPTS } from "@/lib/mcp/setup";

const CLIENTS: Array<[string, string?]> = [["Claude", "/claude.png"], ["ChatGPT"], ["Claude Code", "/claude.png"], ["Codex", "/codex.png"], ["Cursor"], ["Gemini CLI", "/gemini.png"]];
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
        <ul className="home-mcp-clients" aria-label="Works with">{CLIENTS.map(([name, icon]) => <li key={name}>{icon && <Image src={icon} alt="" width={16} height={16} />}{name}</li>)}</ul>
        <McpQuickAdd url={base ? `${base}/api/mcp` : ""} />
      </div>
      <figure className="home-mcp-terminal" aria-label="Example of asking Claude about your own search data">
        <figcaption><i /><i /><i /><span>claude · seo studio mcp</span></figcaption>
        <pre><code>{`> which keywords are closest to page one?

● seo-studio.get_keyword_opportunities(domain: "example.com")
  keyword                    position   impressions
  teak dining table           11.4       1,240
  sheesham coffee table       12.8       860
  wooden shoe rack            14.1       410

✓ Read from your saved Search Console data.
↳ Nothing is changed on your site.`}</code></pre>
        <small>Example only. Your own numbers appear when you connect.</small>
      </figure>
    </div>
  </section>;
}
