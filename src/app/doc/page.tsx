import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Cable, CircleHelp, Layers3, ShieldCheck, Sparkles } from "lucide-react";
import { SiteFooter } from "@/components/marketing/homepage-sections";
import { BlogHeader } from "@/components/blog/blog-chrome";
import { CopyButton, McpQuickAdd } from "@/components/workspace/mcp-quick-add";
import { featureGroups } from "@/lib/docs/features";
import { AGENT_COMMANDS, CHECK_PROMPT, MCP_PROMPTS, MCP_TOOL_SUMMARY, PLUGIN_DOWNLOAD, listings, setupPrompt, updatePrompt } from "@/lib/mcp/setup";
import "./doc.css";

export const metadata: Metadata = {
  title: "SEO Studio Docs | Connect ChatGPT, Claude and MCP",
  alternates: { canonical: "/doc" },
  description: "Install SEO Studio in ChatGPT or Claude, connect the SEO Studio MCP app, and learn about all fourteen guided SEO skills and tools.",
};

const skills = [
  ["seo-audit", "SEO audit", "Review saved site audits, prioritize fixes, and tie each recommendation to page evidence."],
  ["seo-coach", "SEO coach", "Understand SEO Studio data and choose practical next steps in plain language."],
  ["keyword-research", "Keyword research", "Find keyword opportunities from Search Console and clearly labeled idea sources."],
  ["keyword-clustering", "Keyword clustering", "Group returned search queries by topic and map them to existing or proposed pages."],
  ["competitive-landscape", "Competitive landscape", "Map saved competitors, shared search topics, and evidence-backed gaps."],
  ["competitor-analysis", "Competitor analysis", "Compare one competitor using the search and research evidence available to your account."],
  ["link-prospecting", "Link prospecting", "Qualify possible prospects from saved backlink and search evidence; draft outreach only when asked."],
  ["local-seo", "Local SEO", "Review saved listings, Business Profile details, and available review information."],
  ["ai-visibility-audit", "AI visibility audit", "Separate technical AI search readiness from observed AI answers and citations."],
  ["ai-prompt-research", "AI prompt research", "Find customer questions to test and review saved AI answer checks."],
  ["seo-project-setup", "SEO project setup", "Prepare website, goals, market, competitors, and data-source context for SEO Studio workflows."],
  ["seo-report", "SEO report", "Turn available SEO evidence into a concise verdict and prioritized action plan."],
  ["setup-seo-studio", "Setup SEO Studio", "Connect SEO Studio to the agent you use, sign in, and check that the tools work."],
  ["deslop", "Deslop", "Rewrite AI-sounding copy, such as page text and outreach emails, so it reads like a person wrote it."],
] as const;

const setupUrl = `${(process.env.NEXT_PUBLIC_APP_URL ?? "https://seostudio.vercel.app").replace(/\/$/, "")}/api/mcp`;

function DocSection({ id, eyebrow, title, intro, children }: { id: string; eyebrow: string; title: string; intro: string; children: ReactNode }) {
  return <section id={id} className="seo-doc-section"><p className="seo-doc-eyebrow">{eyebrow}</p><h2>{title}</h2><p className="seo-doc-intro">{intro}</p>{children}</section>;
}

export default function DocsPage() {
  const published = listings();
  return <>
    <a className="skip-link" href="#docs-main">Skip to documentation</a>
    <BlogHeader />
    <main id="docs-main" className="seo-doc-page">
      <div className="seo-doc-topbar"><div className="seo-doc-topbar-inner"><Link href="/doc" className="seo-doc-brand"><BookOpen size={17} aria-hidden="true" /> SEO STUDIO <span>DOCS</span></Link><nav aria-label="Documentation shortcuts"><Link href="/mcp">MCP setup</Link><Link href="/dashboard/integrations">Integrations <ArrowRight size={13} aria-hidden="true" /></Link></nav></div></div>
      <div className="seo-doc-layout">
        <aside className="seo-doc-sidebar"><p>GET STARTED</p><a href="#features">What is inside</a><a href="#install">Install SEO Studio</a><a href="#chatgpt">ChatGPT</a><a href="#claude">Claude</a><a href="#mcp-app">SEO Studio app</a><a href="#agents">Other agents</a><p>GUIDES</p><a href="#skills">Agent skills</a><a href="#tools">MCP tools</a><a href="#prompts">Prompts</a><a href="#integrations">Data integrations</a><a href="#update">Update skills</a><p>HELP</p><a href="#check">Check the connection</a><a href="#support">Support &amp; troubleshooting</a></aside>
        <article className="seo-doc-content">
          <header className="seo-doc-hero"><p className="seo-doc-eyebrow"><Sparkles size={14} aria-hidden="true" /> SEO STUDIO DOCUMENTATION</p><h1>Connect SEO Studio to your AI workspace.</h1><p>Install the SEO Studio plugin for guided workflows, connect its MCP app, and use your own audits, search data, and saved reports in ChatGPT or Claude.</p><div className="seo-doc-hero-actions"><Link className="seo-doc-primary" href="#install">Install SEO Studio <ArrowRight size={15} aria-hidden="true" /></Link><Link className="seo-doc-secondary" href="/mcp">MCP setup guide</Link></div></header>

          <DocSection id="features" eyebrow="00 / WHAT IS INSIDE" title="Everything in SEO Studio" intro="These are the pages in your workspace. Sign in to open them. Each page shows where its data comes from and when it was last updated, and says plainly when something needs data you have not connected.">
            <div className="seo-doc-feature-groups">{featureGroups().map((group) => <section key={group.title} className="seo-doc-feature-group"><h3>{group.title}</h3><ul>{group.items.map((item) => <li key={item.href}><Link href={item.href}>{item.label}</Link><p>{item.text}</p></li>)}</ul></section>)}</div>
          </DocSection>

          <DocSection id="install" eyebrow="01 / INSTALL" title="Choose your AI app" intro="SEO Studio has one connected MCP app and fourteen workflow skills. When a public listing is available, these buttons will open its install page. For now, they open the provider setup and copy the server address.">
            <div className="seo-doc-installer"><McpQuickAdd url={setupUrl} compact guide={false} /><p>Approve access on the SEO Studio sign-in screen. You can disconnect an app later from Integrations. The custom MCP connection provides the app’s tools and prompts; it does not install the fourteen skill files.</p></div>
            <div className="seo-doc-install-grid">
              <section className="seo-doc-install-card" id="chatgpt"><div className="seo-doc-platform">CHATGPT <b>{published.chatgpt ? "Public listing" : "Custom MCP setup"}</b></div><h3>{published.chatgpt ? "Install the SEO Studio plugin" : "Connect SEO Studio to ChatGPT"}</h3><ol><li>For the public listing, select <b>Install SEO Studio</b> and approve the connection.</li><li>Until then, open <b>Plugins → + → Add custom MCP server</b>. Name it SEO Studio, paste the copied address as the HTTPS endpoint, choose OAuth, accept the risk notice, and select <b>Create as a plugin</b>.</li><li>Review the tools and finish installing the private connection. Then sign in to SEO Studio and approve access. ChatGPT plan and workspace permissions may limit custom MCP setup.</li></ol></section>
              <section className="seo-doc-install-card" id="claude"><div className="seo-doc-platform">CLAUDE <b>{published.claude ? "Public listing" : "Custom connector"}</b></div><h3>{published.claude ? "Install the SEO Studio connector" : "Connect SEO Studio to Claude"}</h3><ol><li>The button opens Claude’s SEO Studio listing when published; otherwise it opens a prefilled custom connector form.</li><li>If needed, choose <b>+ Add → Add custom connector</b>. Confirm the server address and continue with OAuth.</li><li>Sign in to SEO Studio and approve access. The custom connector provides MCP tools and prompts, not the fourteen packaged skill files.</li></ol></section>
            </div>
            {(!published.chatgpt || !published.claude) && <p className="seo-doc-review-note"><ShieldCheck size={15} aria-hidden="true" /> Public marketplace install buttons work only after their listings are approved and published. The setup links cannot create or approve a listing, and adding a custom MCP server does not install the fourteen skills.</p>}
          </DocSection>

          <DocSection id="mcp-app" eyebrow="02 / THE APP" title="One SEO Studio app, fourteen guided skills" intro="The MCP app is the secure connection to your SEO Studio account. The plugin package also includes fourteen repeatable skills that guide the AI through common SEO work.">
            <div className="seo-doc-app-card"><div className="seo-doc-app-icon"><Cable size={20} aria-hidden="true" /></div><div><p className="seo-doc-eyebrow">REMOTE MCP APP · OAUTH</p><h3>SEO Studio</h3><p>Reads websites, audits, keyword opportunities, rankings, backlink reports, local SEO records, and AI visibility data available to your account. It cannot edit your website.</p><code>{setupUrl}</code></div></div>
            <div className="seo-doc-note"><ShieldCheck size={16} aria-hidden="true" /><p><b>Access stays under your control.</b> Sign in and approve the connection on SEO Studio. Connecting the app does not connect Google for you; link Search Console or Analytics separately in your account.</p></div>
          </DocSection>

          <DocSection id="agents" eyebrow="02B / AGENT SETUP" title="Set up Claude Code, Codex and other agents" intro="Paste the setup prompt into your agent and it installs SEO Studio and tells you what to approve. Or follow the commands for your agent below.">
            <div className="seo-doc-installer"><CopyButton className="mcp-inline-copy" text={setupPrompt(setupUrl, published)} label="Copy setup prompt" done="Copied" /><p>Approve the sign-in in your browser when asked. The plugin includes the fourteen skills. A plain connector has the tools only. After setup, ask your agent to use <b>seo-coach</b>.</p></div>
            <div className="seo-doc-install-grid">
              <section className="seo-doc-install-card"><h3>Claude Code</h3><p>Run inside Claude Code. If Claude asks you to activate the plugin, run <code>/reload-plugins</code>, then try <code>/seo-studio:seo-coach</code>.</p><pre className="seo-doc-code">{AGENT_COMMANDS.claudeInstall}</pre></section>
              <section className="seo-doc-install-card"><h3>Claude Cowork and Claude on the web</h3><p>On a paid plan, open Customize, then Plugins, then Add marketplace from a repository, and enter <code>https://github.com/dhirajmistry98/seo-automation-platform</code>. On the Free plan, add the connector from <Link href="/mcp#claude">/mcp</Link>, then upload single skill zips under Customize, then Skills. Skills in chat need Code execution and file creation turned on in Settings, then Capabilities.</p></section>
              <section className="seo-doc-install-card"><h3>Codex CLI</h3><p>Run in your terminal. Reload or restart Codex if the plugin is not there yet.</p><pre className="seo-doc-code">{AGENT_COMMANDS.codexInstall}</pre></section>
              <section className="seo-doc-install-card"><h3>Codex in the ChatGPT desktop app</h3><p>Open Codex, start a new chat and paste the setup prompt. A local Codex install does not connect chatgpt.com. Add the connector in ChatGPT separately.</p></section>
              <section className="seo-doc-install-card"><h3>Hermes</h3><p>Use the setup prompt to connect the server. Then install a skill from the hub, and repeat for the others you want.</p><pre className="seo-doc-code">{AGENT_COMMANDS.hermesInstall}</pre></section>
              <section className="seo-doc-install-card"><h3>Cursor, Grok Bot and any other agent</h3><p>Connect the server address, then add the skills with the skills tool.</p><pre className="seo-doc-code">{AGENT_COMMANDS.skillsInstall}</pre></section>
            </div>
            <p className="seo-doc-review-note"><ShieldCheck size={15} aria-hidden="true" /> The marketplace commands work once this repository is public on GitHub, which it is. The Codex, Hermes and skills-tool commands follow those tools&apos; documented syntax and have not been tested against SEO Studio yet. Check each tool&apos;s help if a command is rejected. You can also <a href={PLUGIN_DOWNLOAD} download>download the plugin zip</a>.</p>
          </DocSection>

          <DocSection id="skills" eyebrow="03 / AGENT SKILLS" title="The 14 SEO Studio skills" intro="Each skill follows a focused workflow and uses the app’s available tools. The AI reports when your account lacks data instead of filling gaps with made-up numbers.">
            <div className="seo-doc-skills">{skills.map(([slug, name, description], index) => <article key={slug} id={`skill-${slug}`}><span>{String(index + 1).padStart(2, "0")}</span><div><h3>{name}</h3><p>{description}</p></div><Layers3 size={16} aria-hidden="true" /></article>)}</div>
          </DocSection>

          <DocSection id="tools" eyebrow="04 / REFERENCE" title={`${MCP_TOOL_SUMMARY.length} MCP tools`} intro="These are the tools exposed by the SEO Studio MCP server. Results are limited to the connected account and data available for each website.">
            <div className="seo-doc-reference-list">{MCP_TOOL_SUMMARY.map(([name, description]) => <article key={name}><code>{name}</code><p>{description}</p></article>)}</div>
          </DocSection>

          <DocSection id="prompts" eyebrow="05 / PROMPTS" title={`${MCP_PROMPTS.length} ready-made prompts`} intro="Use a prompt by name in clients that show MCP prompts, or ask the same question in ordinary language.">
            <div className="seo-doc-reference-list">{MCP_PROMPTS.map((prompt) => <article key={prompt.name}><code>/{prompt.name.replaceAll("_", "-")}</code><p>{prompt.description}</p></article>)}</div>
          </DocSection>

          <DocSection id="integrations" eyebrow="06 / DATA INTEGRATIONS" title="Connect your data sources" intro="The MCP app uses websites and saved reports available to your SEO Studio account. Connect data providers separately to make their reports available.">
            <div className="seo-doc-integration-row"><div><h3>Google Search Console and Analytics</h3><p>Authorize the properties you want SEO Studio to read. Access and report coverage depend on your Google account permissions.</p></div><Link href="/dashboard/integrations">Open Integrations <ArrowRight size={14} aria-hidden="true" /></Link></div>
            <div className="seo-doc-integration-row"><div><h3>Website and saved SEO data</h3><p>Add a website, verify ownership, and run or import reports. The AI app can only read what your SEO Studio account can access.</p></div><Link href="/dashboard/websites">Manage websites <ArrowRight size={14} aria-hidden="true" /></Link></div>
            <p className="seo-doc-last-link"><CircleHelp size={15} aria-hidden="true" /> Need help? Visit <Link href="/support">SEO Studio Support</Link> or read the <Link href="/mcp">full MCP setup steps</Link>.</p>
          </DocSection>

          <DocSection id="update" eyebrow="07 / UPDATES" title="Keep your skills up to date" intro="When SEO Studio improves its skills, update the copies in your agent. Updating the connection alone does not update skill files.">
            <div className="seo-doc-installer"><CopyButton className="mcp-inline-copy" text={updatePrompt(setupUrl)} label="Copy update prompt" done="Copied" /><p>Paste it into the agent where you use SEO Studio. It checks how the skills were installed, keeps your connection and your own edits, and updates the right way.</p></div>
            <div className="seo-doc-install-grid">
              <section className="seo-doc-install-card"><h3>Claude Code</h3><pre className="seo-doc-code">{AGENT_COMMANDS.claudeUpdate}</pre></section>
              <section className="seo-doc-install-card"><h3>Codex CLI</h3><pre className="seo-doc-code">{AGENT_COMMANDS.codexUpdate}</pre></section>
              <section className="seo-doc-install-card"><h3>Hermes</h3><pre className="seo-doc-code">{AGENT_COMMANDS.hermesUpdate}</pre></section>
              <section className="seo-doc-install-card"><h3>Skills tool</h3><pre className="seo-doc-code">{AGENT_COMMANDS.skillsUpdate}</pre></section>
              <section className="seo-doc-install-card"><h3>Uploaded zips</h3><p>Download the new zips from <Link href="/mcp#skills">/mcp</Link> and upload them again under Customize, then Skills. Back up skills you edited first.</p></section>
              <section className="seo-doc-install-card"><h3>ChatGPT</h3><p>Start a new chat to load the latest tools. For a custom connection, open its details and select Refresh first.</p></section>
            </div>
          </DocSection>

          <DocSection id="check" eyebrow="08 / CHECK" title="Check that SEO Studio is connected" intro="Send this in a new chat with SEO Studio selected. Both reads are free and change nothing.">
            <pre className="seo-doc-code">{CHECK_PROMPT}</pre>
            <div className="seo-doc-reference-list">
              <article><code>Claude</code><p>Type <code>/</code> and look for SEO Studio skills such as seo-coach.</p></article>
              <article><code>ChatGPT</code><p>Select SEO Studio with <code>@</code> or the + menu, then ask which SEO Studio skills it can use. The @ menu shows the app, not its skills.</p></article>
              <article><code>Codex</code><p>Type <code>$</code> and look for seo-coach.</p></article>
              <article><code>Other agents</code><p>Look for seo-coach in the skills list or skills folder.</p></article>
            </div>
            <p className="seo-doc-last-link"><CircleHelp size={15} aria-hidden="true" /> If your agent can list websites but has no skills, it has the tools only. Add the plugin or the skill zips above. An empty website list still means the connection works: add a website at <Link href="/dashboard/websites">Websites</Link>.</p>
          </DocSection>

          <DocSection id="support" eyebrow="09 / SUPPORT" title="Support and troubleshooting" intro="This page is the main SEO Studio setup guide. Use these steps when a button opens a directory instead of immediately installing an app.">
            <div className="seo-doc-install-grid">
              <article className="seo-doc-install-card"><h3>Why ChatGPT does not install it automatically</h3><ol><li>Without a published SEO Studio marketplace listing, the ChatGPT button opens the Plugins page and copies the MCP address.</li><li>In ChatGPT, choose <b>+</b>, then <b>Add custom MCP server</b>. Enter the copied endpoint, choose OAuth, accept the notice, then select <b>Create as a plugin</b> and finish installation.</li><li>This private connection exposes the SEO Studio app tools and prompts. It does not add the fourteen plugin skill files.</li></ol><p><a href="https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt" target="_blank" rel="noreferrer">Read OpenAI’s custom MCP setup guide</a>.</p></article>
              <article className="seo-doc-install-card"><h3>Why Claude asks you to confirm</h3><ol><li>The Claude button opens the SEO Studio listing when one is published, or the prefilled custom connector form for now.</li><li>In the custom form, review the SEO Studio address, add the connector, and approve OAuth on the SEO Studio sign-in page.</li><li>Custom connectors expose MCP tools and prompts. They do not install the fourteen plugin skill files.</li></ol></article>
            </div>
            <div className="seo-doc-install-grid">
              <article className="seo-doc-install-card"><h3>It says it cannot reach SEO Studio</h3><ol><li>Check that the server address is exactly <code>{setupUrl}</code>, with <code>https://</code>.</li><li>Check that SEO Studio is installed, signed in and selected in this chat, then start a new chat.</li><li>If sign-in failed, remove the connection and add it again, then press Allow on the SEO Studio screen.</li></ol></article>
              <article className="seo-doc-install-card"><h3>Skills do not appear</h3><ol><li>Skills come only from the plugin or uploaded zips, not from a plain connector.</li><li>In Claude Code run <code>/reload-plugins</code>. In other agents restart or start a new session.</li><li>Run the update steps above, then check for seo-coach.</li></ol></article>
              <article className="seo-doc-install-card"><h3>My websites are missing</h3><ol><li>Add and verify the website at <Link href="/dashboard/websites">Websites</Link>.</li><li>Connect Search Console or Analytics in <Link href="/dashboard/integrations">Integrations</Link>. Connecting the app does not connect Google.</li><li>Still stuck? Open <Link href="/support">Support</Link> and say what you tried and the error shown. Never send passwords or keys.</li></ol></article>
            </div>
            <p className="seo-doc-review-note"><ShieldCheck size={15} aria-hidden="true" /> The 14 skills are part of the packaged SEO Studio plugin. They become installable from ChatGPT or Claude after the respective public listing is approved and published. Listing publication is separate from connecting this website to the MCP server.</p>
            <p className="seo-doc-last-link"><CircleHelp size={15} aria-hidden="true" /> Account data: <Link href="/dashboard/websites">manage websites</Link> · <Link href="/dashboard/integrations">connect integrations</Link> · <Link href="/privacy">privacy policy</Link> · <Link href="/terms">terms</Link>.</p>
          </DocSection>
        </article>
      </div>
    </main>
    <SiteFooter />
  </>;
}
