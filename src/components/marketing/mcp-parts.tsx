import Image from "next/image";

/** The apps we show icons for. Only these three logos are used. */
export const CLIENT_ICONS = { claude: "/claude.png", codex: "/codex.png", gemini: "/gemini.png" } as const;
const CLIENTS: Array<[string, string]> = [["Claude", CLIENT_ICONS.claude], ["Claude Code", CLIENT_ICONS.claude], ["Codex", CLIENT_ICONS.codex], ["Gemini CLI", CLIENT_ICONS.gemini]];

export function ClientChips() {
  return <ul className="home-mcp-clients" aria-label="Works with">{CLIENTS.map(([name, icon]) => <li key={name} title={name}><Image src={icon} alt="" width={24} height={24} /><span className="sr-only">{name}</span></li>)}</ul>;
}

/** A labelled example of asking an AI app about your own search data. The numbers are not real. */
export function McpTerminal() {
  return <figure className="home-mcp-terminal" aria-label="Example of asking Claude about your own search data">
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
  </figure>;
}
