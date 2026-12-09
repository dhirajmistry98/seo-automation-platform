import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Cable, CircleHelp, Layers3, ShieldCheck, Sparkles } from "lucide-react";
import { SiteFooter } from "@/components/marketing/homepage-sections";
import { BlogHeader } from "@/components/blog/blog-chrome";
import { McpQuickAdd } from "@/components/workspace/mcp-quick-add";
import { MCP_PROMPTS, MCP_TOOL_SUMMARY, listings } from "@/lib/mcp/setup";
import "./doc.css";

export const metadata: Metadata = {
  title: "SEO Studio Docs | Connect ChatGPT, Claude and MCP",
  alternates: { canonical: "/doc" },
  description: "Install SEO Studio in ChatGPT or Claude, connect the SEO Studio MCP app, and learn about all twelve guided SEO skills and tools.",
};

const skills = [
  ["seo-audit", "SEO audit", "Review saved site audits, prioritize fixes, and tie each recommendation to page evidence."],
  ["seo-coach", "SEO coach", "Understand SEO Studio data and choose practical next steps in plain language."],
  ["keyword-research", "Keyword research", "Find keyword opportunities from Search Console and clearly labeled idea sources."],
  ["keyword-clustering", "Keyword clustering", "Group returned search queries by topic and map them to existing or proposed pages."],
  ["competitive-landscape", "Competitive landscape", "Map saved competitors, shared search topics, and evidence-backed gaps."],
  ["competitor-analysis", "Competitor analysis", "Compare one competitor using the search and research evidence available to your account."],
  ["backlink-review", "Backlink review", "Review saved backlink checks and uploaded exports with their source and date."],
  ["local-seo", "Local SEO", "Review saved listings, Business Profile details, and available review information."],
  ["ai-visibility-audit", "AI visibility audit", "Separate technical AI search readiness from observed AI answers and citations."],
  ["ai-prompt-research", "AI prompt research", "Find customer questions to test and review saved AI answer checks."],
  ["rank-tracking-review", "Rank tracking review", "Explain saved positions and movements while matching market, device, and period."],
  ["seo-report", "SEO report", "Turn available SEO evidence into a concise verdict and prioritized action plan."],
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
        <aside className="seo-doc-sidebar"><p>GET STARTED</p><a href="#install">Install SEO Studio</a><a href="#chatgpt">ChatGPT</a><a href="#claude">Claude</a><a href="#mcp-app">SEO Studio app</a><p>GUIDES</p><a href="#skills">Agent skills</a><a href="#tools">MCP tools</a><a href="#prompts">Prompts</a><a href="#integrations">Data integrations</a><p>HELP</p><Link href="/support">Troubleshooting</Link></aside>
        <article className="seo-doc-content">
          <header className="seo-doc-hero"><p className="seo-doc-eyebrow"><Sparkles size={14} aria-hidden="true" /> SEO STUDIO DOCUMENTATION</p><h1>Connect SEO Studio to your AI workspace.</h1><p>Install the SEO Studio plugin for guided workflows, connect its MCP app, and use your own audits, search data, and saved reports in ChatGPT or Claude.</p><div className="seo-doc-hero-actions"><Link className="seo-doc-primary" href="#install">Install SEO Studio <ArrowRight size={15} aria-hidden="true" /></Link><Link className="seo-doc-secondary" href="/mcp">MCP setup guide</Link></div></header>

          <DocSection id="install" eyebrow="01 / INSTALL" title="Choose your AI app" intro="The plugin package includes one SEO Studio app connection and twelve workflow skills. Use the buttons to open ChatGPT or Claude’s setup flow.">
            <div className="seo-doc-installer"><McpQuickAdd url={setupUrl} compact guide={false} /><p>Approve access on the SEO Studio sign-in screen. You can disconnect an app later from Integrations.</p></div>
            <div className="seo-doc-install-grid">
              <section className="seo-doc-install-card" id="chatgpt"><div className="seo-doc-platform">CHATGPT <b>{published.chatgpt ? "Public listing" : "Custom MCP setup"}</b></div><h3>{published.chatgpt ? "Install the SEO Studio plugin" : "Connect SEO Studio to ChatGPT"}</h3><ol><li>When the public listing is available, the button opens the SEO Studio listing and you can choose <b>Install plugin</b>.</li><li>Until then, choose <b>Plugins → + → Add custom MCP server</b>, name it SEO Studio, paste the copied address, and select OAuth.</li><li>Sign in to SEO Studio and approve the connection. The custom server exposes tools and prompts; the packaged skills are included with the public plugin listing.</li></ol></section>
              <section className="seo-doc-install-card" id="claude"><div className="seo-doc-platform">CLAUDE <b>{published.claude ? "Public listing" : "Custom connector"}</b></div><h3>{published.claude ? "Install the SEO Studio connector" : "Connect SEO Studio to Claude"}</h3><ol><li>The button opens Claude’s SEO Studio connection flow. If the public listing is not published, it opens a prefilled custom connector form.</li><li>Choose <b>+ Add → Add custom connector</b> if the form is not already open. Confirm the server address and continue with OAuth.</li><li>Sign in to SEO Studio and approve access. The packaged skills are installed through the public plugin listing after publication.</li></ol></section>
            </div>
            {!published.chatgpt && <p className="seo-doc-review-note"><ShieldCheck size={15} aria-hidden="true" /> The ChatGPT public listing is being prepared. Its directory install button will point directly to the SEO Studio listing after publisher verification, review, and publication.</p>}
          </DocSection>

          <DocSection id="mcp-app" eyebrow="02 / THE APP" title="One SEO Studio app, twelve guided skills" intro="The MCP app is the secure connection to your SEO Studio account. The plugin package also includes twelve repeatable skills that guide the AI through common SEO work.">
            <div className="seo-doc-app-card"><div className="seo-doc-app-icon"><Cable size={20} aria-hidden="true" /></div><div><p className="seo-doc-eyebrow">REMOTE MCP APP · OAUTH</p><h3>SEO Studio</h3><p>Reads websites, audits, keyword opportunities, rankings, backlink reports, local SEO records, and AI visibility data available to your account. It cannot edit your website.</p><code>{setupUrl}</code></div></div>
            <div className="seo-doc-note"><ShieldCheck size={16} aria-hidden="true" /><p><b>Access stays under your control.</b> Sign in and approve the connection on SEO Studio. Connecting the app does not connect Google for you; link Search Console or Analytics separately in your account.</p></div>
          </DocSection>

          <DocSection id="skills" eyebrow="03 / AGENT SKILLS" title="The 12 SEO Studio skills" intro="Each skill follows a focused workflow and uses the app’s available tools. The AI reports when your account lacks data instead of filling gaps with made-up numbers.">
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
        </article>
      </div>
    </main>
    <SiteFooter />
  </>;
}
