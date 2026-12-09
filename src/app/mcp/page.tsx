import type { Metadata } from "next";
import { connection } from "next/server";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { SiteFooter } from "@/components/marketing/homepage-sections";
import { BlogHeader } from "@/components/blog/blog-chrome";
import { ClientChips, McpTerminal } from "@/components/marketing/mcp-parts";
import { CopyButton, McpQuickAdd } from "@/components/workspace/mcp-quick-add";
import { MCP_PROMPTS, MCP_TOOL_SUMMARY, listings } from "@/lib/mcp/setup";
import "../home-motion.css";

export const instant = false;

export const metadata: Metadata = {
  title: "SEO Studio for Claude and ChatGPT | SEO STUDIO",
  alternates: { canonical: "/mcp" },
  description: "Connect SEO Studio to Claude, ChatGPT or any MCP app, and ask questions about your own Search Console, Analytics, audit and keyword data.",
};

export default async function McpPage() {
  await connection();
  const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ?? "";
  const url = base ? `${base}/api/mcp` : "";
  const published = listings();
  return <>
    <BlogHeader />
    <main id="mcp-main" className="marketing-guide mcp-page">
      <section className="marketing-guide-hero">
        <div className="mcp-wrap mcp-hero">
          <div>
            <p className="marketing-guide-eyebrow"><span aria-hidden="true" /> MCP FOR AI APPS</p>
            <h1>Get superpowers in the AI app you already use.</h1>
            <p className="marketing-guide-lede">Connect SEO Studio to Claude, ChatGPT, Claude Code, Codex, Gemini CLI or any app that supports MCP. Then ask in plain words about your own search data.</p>
            <ClientChips />
            <McpQuickAdd url={url} guide={false} />
            <p className="marketing-guide-public-note"><ShieldCheck size={15} aria-hidden="true" /> The AI can read your reports. It cannot change your site, and you approve access on a screen first.</p>
          </div>
          <McpTerminal />
        </div>
      </section>

      <div className="mcp-wrap">
        <section className="mcp-block">
          <p className="marketing-guide-kicker">Ready-made prompts</p>
          <h2>Ask for these by name</h2>
          <p className="mcp-lead">In apps that show MCP prompts, choose one. Otherwise type the same request in your own words.</p>
          <div className="mcp-cards">{MCP_PROMPTS.map((prompt) => <article className="mcp-card" key={prompt.name}><code>/{prompt.name.replaceAll("_", "-")}</code><p>{prompt.description}</p></article>)}</div>
        </section>

        <section className="mcp-block">
          <p className="marketing-guide-kicker">What it can read</p>
          <h2>{MCP_TOOL_SUMMARY.length} tools for your SEO data</h2>
          <p className="mcp-lead">Only your own connected data and saved reports. Search volume, competitor traffic and backlink indexes are not included unless you upload them.</p>
          <div className="mcp-cards">{MCP_TOOL_SUMMARY.map(([name, text]) => <article className="mcp-card" key={name}><code>{name}</code><p>{text}</p></article>)}</div>
        </section>

        <section className="mcp-block" id="setup">
          <p className="marketing-guide-kicker">Setup</p>
          <h2>Connect in a minute</h2>
          <p className="mcp-lead">You need an SEO Studio account with a verified website. You can disconnect any app later from Integrations.</p>
          <div className="mcp-cards is-steps">
            <article className="mcp-card" id="claude">
              <header><Image src="/claude.png" alt="" width={28} height={28} /><h3>Claude</h3></header>
              {published.claude ? <ol><li>Press <b>Add to Claude</b> above and select <b>Connect</b>.</li><li>Sign in and press <b>Allow</b> on the SEO Studio screen.</li></ol> : <ol><li>Press <b>Connect to Claude</b> above. In Connectors, choose <b>+ Add</b>, then <b>Add custom connector</b> if the form is not already open.</li><li>Paste the copied server address if needed, select OAuth, and continue.</li><li>Sign in and press <b>Allow</b> on the SEO Studio screen.</li></ol>}
            </article>
            <article className="mcp-card" id="chatgpt">
              <header><Image src="/codex.png" alt="" width={28} height={28} /><h3>ChatGPT</h3></header>
              {published.chatgpt ? <ol><li>Press <b>Add to ChatGPT</b> above and select <b>Install plugin</b>.</li><li>Sign in and press <b>Allow</b> on the SEO Studio screen.</li></ol> : <ol><li>Press <b>Set up in ChatGPT</b> above to open ChatGPT Plugins and copy the server address.</li><li>Choose <b>+</b>, then <b>Add custom MCP server</b>. Name it SEO Studio, paste the address, and select OAuth. This option depends on your plan and workspace permissions.</li><li>Create and install the private connection, then sign in and press <b>Allow</b> on the SEO Studio screen.</li></ol>}
              {url && <p className="mcp-address"><code>{url}</code><CopyButton className="mcp-inline-copy" text={url} label="Copy address" done="Copied" /></p>}
            </article>
            <article className="mcp-card" id="agents">
              <header><Image src="/gemini.png" alt="" width={28} height={28} /><h3>Claude Code, Gemini CLI and others</h3></header>
              <ol><li>Press <b>Copy setup prompt</b> above.</li><li>Paste it into the app. It sets itself up and tells you what to approve.</li><li>Check that <code>list_websites</code> works.</li></ol>
            </article>
          </div>
          <div className="mcp-cta"><Link href="/dashboard/integrations" className="button-primary">Open connection settings <ArrowRight size={15} aria-hidden="true" /></Link></div>
        </section>
      </div>
    </main>
    <SiteFooter />
  </>;
}
