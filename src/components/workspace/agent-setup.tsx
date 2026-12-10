"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, CheckCircle2, Download, Package } from "lucide-react";
import { CopyButton } from "./mcp-quick-add";
import { CHATGPT_PLUGINS_URL, PLUGIN_DOWNLOAD, PLUGIN_SKILLS, claudeAddLink, listings, setupPrompt, updatePrompt } from "@/lib/mcp/setup";

type Connection = { clientId: string; name: string; connectedAt: string | null; lastUsedAt: string | null };
const AGENTS: Array<[string, string]> = [["ChatGPT", "/codex.png"], ["Claude", "/claude.png"], ["Claude Code", "/claude.png"], ["Codex", "/codex.png"], ["Gemini CLI", "/gemini.png"]];
const when = (value: string | null) => (value ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "");

/** Connection status from /api/mcp/access. Polls while nothing is connected and the tab is visible, so the page updates soon after you approve an app. */
function useConnections() {
  const [connections, setConnections] = useState<Connection[] | null>(null);
  useEffect(() => {
    let live = true;
    let timer = 0;
    const load = async () => {
      if (document.visibilityState === "visible") {
        try {
          const response = await fetch("/api/mcp/access", { cache: "no-store" });
          const data = await response.json();
          if (live && response.ok) setConnections(data.connections ?? []);
          if (data.connections?.length) return;
        } catch { /* try again on the next tick */ }
      }
      if (live) timer = window.setTimeout(load, 4000);
    };
    void load();
    return () => { live = false; window.clearTimeout(timer); };
  }, []);
  return connections;
}

export function AgentSetup({ url, tab }: { url: string; tab: "setup" | "skills" }) {
  const links = listings();
  const connections = useConnections();
  const [started, setStarted] = useState(false);
  const connected = Boolean(connections?.length);
  const nav = <nav className="agent-tabs" aria-label="Agent setup sections"><Link href="/dashboard/ai-agents" aria-current={tab === "setup" ? "page" : undefined}>Set up your agent</Link><Link href="/dashboard/ai-agents?tab=skills" aria-current={tab === "skills" ? "page" : undefined}>Skills <b>{PLUGIN_SKILLS.length}</b></Link></nav>;

  if (tab === "skills") return <>{nav}
    <section className="workspace-section agent-section">
      <header><h2>Skills <span>{PLUGIN_SKILLS.length}</span></h2><p>The SEO Studio plugin installs these. Ask for one by name when you want a full workflow instead of a quick answer.</p></header>
      <ul className="agent-skills">{PLUGIN_SKILLS.map(([name, text]) => <li key={name}><Link href={`/doc#skill-${name}`}><code>/{name}</code><span>{text}</span><ArrowUpRight size={15} aria-hidden="true" /></Link></li>)}</ul>
      <p className="agent-foot"><a href={PLUGIN_DOWNLOAD} download><Download size={14} aria-hidden="true" /> Download the plugin (.zip)</a> · <Link href="/mcp#skills">Single skill zips for Claude</Link></p>
    </section>
  </>;

  return <>{nav}
    <section className="workspace-section agent-section">
      <header><h2>Connect your agent</h2><p>Paste the setup prompt into your agent to connect SEO Studio and install its skills. It guides you through anything you need to do yourself.</p></header>
      <ul className="agent-list" aria-label="Works with">{AGENTS.map(([name, icon]) => <li key={name}><Image src={icon} alt="" width={16} height={16} />{name}</li>)}<li>or any MCP client</li></ul>
      <div className="agent-plugin">
        <div className="agent-plugin-head"><span><Package size={18} aria-hidden="true" /></span><div><strong>SEO Studio plugin</strong><small>MCP connection + {PLUGIN_SKILLS.length} SEO skills</small></div></div>
        <span onClickCapture={() => setStarted(true)}><CopyButton className={`agent-btn${started ? "" : " is-primary"}`} text={setupPrompt(url, links)} label="Copy setup prompt" done="Setup prompt copied" /></span>
        <div className="agent-plugin-actions">
          <a className="agent-btn" href={links.chatgpt ?? CHATGPT_PLUGINS_URL} target="_blank" rel="noopener noreferrer" onClick={() => setStarted(true)}><Image src="/codex.png" alt="" width={18} height={18} /> Add to ChatGPT</a>
          <a className="agent-btn" href={links.claude ?? claudeAddLink(url)} target="_blank" rel="noopener noreferrer" onClick={() => setStarted(true)}><Image src="/claude.png" alt="" width={18} height={18} /> Add to Claude</a>
        </div>
        {connected ? <p role="status" className="agent-ok"><CheckCircle2 size={16} aria-hidden="true" /> Connected</p>
          : started ? <p role="status" className="agent-note">Approve the connection in your agent. This page updates by itself once it connects.</p> : null}
      </div>
      <p className="agent-foot">Once connected, ask your agent to use <Link href="/doc#skill-seo-coach">seo-coach</Link> to help you choose what to do next. <Link href="/doc#agents">Manual setup <ArrowUpRight size={13} aria-hidden="true" /></Link></p>
    </section>

    <section className="workspace-section agent-section">
      <header><h2>Update your skills</h2><p>Already connected? Paste the update prompt into your agent to get the latest SEO Studio skills while keeping your connection and your own edits.</p></header>
      <div className="agent-row"><CopyButton className="agent-btn" text={updatePrompt(url)} label="Copy update prompt" done="Update prompt copied" /><Link className="agent-link" href="/doc#update">Update instructions <ArrowUpRight size={13} aria-hidden="true" /></Link></div>
    </section>

    <section className="workspace-section agent-section">
      <header><h2>Connection details</h2></header>
      <div className="agent-url"><small>MCP server URL</small><code>{url}</code><CopyButton className="agent-btn is-small" text={url} label="Copy" done="Copied" /></div>
      <div className="agent-apps"><small>Connected apps</small>
        {connections === null ? <p role="status">Loading…</p> : connections.length ? <ul>{connections.map((item) => <li key={item.clientId}><strong>{item.name}</strong><span>{item.connectedAt ? `Connected ${when(item.connectedAt)}` : "Connected"}{item.lastUsedAt ? ` · last used ${when(item.lastUsedAt)}` : ""}</span></li>)}</ul> : <p>No app connected yet.</p>}
      </div>
      <p className="agent-foot">Disconnect apps or create an access key for Cursor, VS Code and other tools in <Link href="/dashboard/integrations#mcp-access-title">Integrations</Link>.</p>
    </section>
  </>;
}
