import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { SiteFooter } from "@/components/marketing/homepage-sections";
import { BlogHeader } from "@/components/blog/blog-chrome";
import { CopyButton, McpQuickAdd } from "@/components/workspace/mcp-quick-add";
import { MCP_PROMPTS, MCP_TOOL_SUMMARY } from "@/lib/mcp/setup";

export const metadata: Metadata = {
  title: "SEO Studio for Claude and ChatGPT | SEO STUDIO",
  alternates: { canonical: "/mcp" },
  description: "Connect SEO Studio to Claude, ChatGPT or any MCP app, and ask questions about your own Search Console, Analytics, audit and keyword data.",
};

export default function McpPage() {
  const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ?? "";
  const url = base ? `${base}/api/mcp` : "";
  return <>
    <BlogHeader />
    <main id="mcp-main" className="marketing-guide">
      <section className="marketing-guide-hero">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <p className="marketing-guide-eyebrow"><span aria-hidden="true" /> MCP FOR AI APPS</p>
          <h1>Get superpowers in the AI app you already use.</h1>
          <p className="marketing-guide-lede">Connect SEO Studio to Claude, ChatGPT, Claude Code, Cursor or any app that supports MCP. Then ask in plain words about your own search data.</p>
          <McpQuickAdd url={url} guide={false} />
          <div className="marketing-guide-hero-actions">
            <Link href="/dashboard/integrations" className="button-primary">Open connection settings <ArrowRight size={15} aria-hidden="true" /></Link>
          </div>
          <p className="marketing-guide-public-note"><ShieldCheck size={15} aria-hidden="true" /> The AI can read your reports. It cannot change your site, and you approve access on a screen first.</p>
        </div>
      </section>
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="marketing-guide-content">
          <section className="marketing-guide-chapter">
            <div className="marketing-guide-chapter-heading"><div><p className="marketing-guide-kicker">Ready-made prompts</p><h2>Ask for these by name</h2><p className="marketing-guide-chapter-intro">In apps that show MCP prompts, choose one. Otherwise type the same request in your own words.</p></div></div>
            <div className="marketing-guide-offering-grid">{MCP_PROMPTS.map((prompt) => <article key={prompt.name}><div><h3><code>/{prompt.name.replaceAll("_", "-")}</code></h3><p>{prompt.description}</p></div></article>)}</div>
          </section>
          <section className="marketing-guide-chapter">
            <div className="marketing-guide-chapter-heading"><div><p className="marketing-guide-kicker">What it can read</p><h2>{MCP_TOOL_SUMMARY.length} tools, all read-only</h2><p className="marketing-guide-chapter-intro">Only your own connected data and saved reports. Search volume, competitor traffic and backlink indexes are not included unless you upload them.</p></div></div>
            <div className="marketing-guide-offering-grid">{MCP_TOOL_SUMMARY.map(([name, text]) => <article key={name}><div><h3><code>{name}</code></h3><p>{text}</p></div></article>)}</div>
          </section>
          <section className="marketing-guide-chapter">
            <div className="marketing-guide-chapter-heading"><div><p className="marketing-guide-kicker">Setup</p><h2>Connect in a minute</h2></div></div>
            <ol className="marketing-guide-step-list">
              <li id="claude"><span>01</span><div><h3>Claude</h3><p>Press <b>Add to Claude</b>, check the name and address in the dialog, confirm, then press <b>Allow</b> on the SEO Studio screen.</p></div></li>
              <li id="chatgpt"><span>02</span><div><h3>ChatGPT</h3><p>Copy the address, add it as a custom app or connector (Developer mode may be needed on your plan), name it SEO Studio, choose OAuth and press <b>Allow</b>.</p>{url && <p><code>{url}</code> <CopyButton className="mcp-inline-copy" text={url} label="Copy address" done="Copied" /></p>}</div></li>
              <li><span>03</span><div><h3>Claude Code, Cursor and others</h3><p>Press <b>Copy setup prompt</b> and paste it into the app. It sets itself up and tells you what to approve.</p></div></li>
            </ol>
            <p className="marketing-guide-callout"><span><ShieldCheck size={15} aria-hidden="true" /></span> You need an SEO Studio account with a verified website. Disconnect any app later from Integrations.</p>
          </section>
        </div>
      </div>
    </main>
    <SiteFooter />
  </>;
}
