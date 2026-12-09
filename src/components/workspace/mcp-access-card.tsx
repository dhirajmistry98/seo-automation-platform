"use client";

import { useEffect, useState } from "react";
import { Check, Copy, KeyRound, LoaderCircle, RotateCcw, ShieldCheck, Unplug } from "lucide-react";
import { McpGuide } from "./mcp-guide";
import { McpQuickAdd } from "./mcp-quick-add";
import { McpDataChecklist } from "./mcp-data-checklist";

type Connection = { clientId: string; name: string; connectedAt: string | null; lastUsedAt: string | null };
type Status = { connections?: Connection[]; active: boolean; oauthConnections: number; tokenPrefix: string | null; createdAt: string | Date | null; lastUsedAt: string | Date | null };

const when = (value: string) => new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

export function McpAccessCard({ websites = [] }: { websites?: string[] }) {
  const [domain, setDomain] = useState(websites[0] ?? "");
  const publicBaseUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || "";
  const endpoint = publicBaseUrl ? `${publicBaseUrl.replace(/\/$/, "")}/api/mcp` : "";
  const [status, setStatus] = useState<Status>({ active: false, oauthConnections: 0, tokenPrefix: null, createdAt: null, lastUsedAt: null });
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/mcp/access", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Connection settings could not be loaded.");
        if (active) setStatus(data);
      })
      .catch((error: unknown) => { if (active) setMessage(error instanceof Error ? error.message : "Connection settings could not be loaded."); })
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  async function createToken() {
    setBusy(true); setMessage(""); setToken(""); setCopied("");
    try {
      const response = await fetch("/api/mcp/access", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "An access key could not be created.");
      setToken(data.token);
      setStatus((current) => ({ ...current, active: true, tokenPrefix: String(data.token).slice(0, 16), createdAt: data.createdAt }));
      setMessage("Copy this key now. It is shown only once.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "An access key could not be created."); }
    finally { setBusy(false); }
  }

  async function revokeToken() {
    setBusy(true); setMessage(""); setToken("");
    try {
      const response = await fetch("/api/mcp/access", { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "The access key could not be revoked.");
      setStatus({ active: false, oauthConnections: 0, tokenPrefix: null, createdAt: null, lastUsedAt: null });
      setMessage("All existing AI app access has been revoked.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "The access key could not be revoked."); }
    finally { setBusy(false); }
  }

  async function remove(query: string, question: string, done: string, apply: (current: Status) => Status) {
    if (!window.confirm(question)) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/mcp/access?${query}`, { method: "DELETE" });
      if (!response.ok) throw new Error("That could not be removed. Please try again.");
      setStatus(apply); setToken(""); setMessage(done);
    } catch (error) { setMessage(error instanceof Error ? error.message : "That could not be removed."); }
    finally { setBusy(false); }
  }
  const disconnect = (item: Connection) => remove(`client=${encodeURIComponent(item.clientId)}`, `Disconnect ${item.name}? It will no longer read your data.`, `${item.name} disconnected.`, (current) => {
    const connections = (current.connections ?? []).filter((entry) => entry.clientId !== item.clientId);
    return { ...current, connections, oauthConnections: connections.length };
  });
  const removeKey = () => remove("target=key", "Revoke the access key? Apps using it will stop working. Apps you approved stay connected.", "Access key revoked.", (current) => ({ ...current, active: false, tokenPrefix: null, createdAt: null, lastUsedAt: null }));

  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); setCopied(label); setMessage(`${label} copied.`); setTimeout(() => setCopied(""), 1600); }
    catch { setMessage("Copying was blocked by your browser. Select and copy the value instead."); }
  }

  return <section className="workspace-section integration-mcp-card" aria-labelledby="mcp-access-title">
    <header>
      <span className="integration-mcp-icon"><KeyRound size={18} aria-hidden="true" /></span>
      <div><p className="workspace-eyebrow">AI APP CONNECTION</p><h2 id="mcp-access-title">Connect an AI app</h2></div>
      <span className={`integration-mcp-status${status.active || status.oauthConnections > 0 ? " is-active" : ""}`}>{status.oauthConnections ? `${status.oauthConnections} AI app${status.oauthConnections === 1 ? "" : "s"} connected` : status.active ? "Access key active" : "Not connected"}</span>
    </header>
    <p className="integration-mcp-copy">Use the remote MCP server to let a supported AI client read saved SEO reports, search your site knowledge and discover competitors from live Google results.</p>
    <p className="integration-mcp-scope"><ShieldCheck size={15} aria-hidden="true" /> Access follows your current website permissions. The AI can’t change site content or integration settings. Running competitor discovery saves its dated report.</p>
    <McpQuickAdd url={endpoint} />
    <div className="mcp-step">
      <h3>Claude or ChatGPT</h3>
      <p>Add a custom connector, name it <b>SEO Studio</b>, paste this address, then press <b>Allow</b>. No key needed.</p>
    <div className="integration-mcp-endpoint"><span><small>Remote MCP URL</small><code>{endpoint || "Set NEXT_PUBLIC_APP_URL to show this URL"}</code></span><button type="button" onClick={() => void copy(endpoint, "MCP URL")} disabled={!endpoint} aria-label="Copy MCP URL">{copied === "MCP URL" ? <Check size={15} /> : <Copy size={15} />}</button></div>
    </div>

    <div className="mcp-step">
      <h3>Connected apps</h3>
      {!ready ? <p role="status">Loading…</p> : status.connections?.length ? <ul className="mcp-apps">{status.connections.map((item) => <li key={item.clientId}>
        <div><b>{item.name}</b><small>{item.connectedAt ? `Connected ${when(item.connectedAt)}` : "Connected"} · {item.lastUsedAt ? `last used ${when(item.lastUsedAt)}` : "no use recorded yet"}</small></div>
        <button type="button" className="is-danger" onClick={() => void disconnect(item)} disabled={busy}><Unplug size={14} />Disconnect</button>
      </li>)}</ul> : <p>No app has been approved yet.</p>}
    </div>

    <McpDataChecklist websites={websites} domain={domain} onChoose={setDomain} />

    <details className="mcp-developer">
      <summary>Developer tools: access key {status.active ? "(active)" : ""}</summary>
      <p className="mcp-note">Only for apps such as Claude Code, Cursor, VS Code or Gemini CLI. Claude and ChatGPT do not need it.</p>
    {status.active && !token && <p className="integration-mcp-key-note">Active key: <code>{status.tokenPrefix}…</code>{status.lastUsedAt ? ` · Last used ${new Date(status.lastUsedAt).toLocaleString()}` : " · Not used yet"}</p>}
    {token && <div className="integration-mcp-token"><label htmlFor="mcp-new-token">Copy your new bearer key now</label><div><input id="mcp-new-token" type="text" value={token} readOnly autoComplete="off" /><button type="button" onClick={() => void copy(token, "Bearer key")}>{copied === "Bearer key" ? <Check size={15} /> : <Copy size={15} />}<span>{copied === "Bearer key" ? "Copied" : "Copy key"}</span></button></div><small>Save it in your AI client. It will not be shown again after you leave this page.</small></div>}
    <div className="integration-mcp-actions">
      <button type="button" onClick={() => void createToken()} disabled={busy || !ready}>{busy ? <LoaderCircle className="site-spin" size={15} /> : status.active ? <RotateCcw size={15} /> : <KeyRound size={15} />}{!ready ? "Loading…" : status.active ? "Replace access key" : "Create access key"}</button>
      {status.active && <button type="button" onClick={() => void removeKey()} disabled={busy}>Revoke key only</button>}
      {(status.active || status.oauthConnections > 0) && <button type="button" className="is-danger" onClick={() => void revokeToken()} disabled={busy}><Unplug size={15} />Revoke all AI access</button>}
    </div>
    </details>
    {message && <p className="integration-mcp-message" role="status">{message}</p>}
    <McpGuide endpoint={endpoint} token={token} domain={domain} />
  </section>;
}
