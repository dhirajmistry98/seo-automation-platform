"use client";
import Link from "next/link";
import { useState } from "react";
import Image from "next/image";
import { ArrowRight, Check, Copy } from "lucide-react";
import { CHATGPT_PLUGINS_URL, claudeAddLink, listings, setupPrompt } from "@/lib/mcp/setup";

/** Copies text and shows a short confirmation. */
export function CopyButton({ text, label, done, className }: { text: string; label: string; done: string; className?: string }) {
  const [state, setState] = useState<"idle" | "done" | "blocked">("idle");
  return <>
    <button type="button" className={className} onClick={async () => {
      try { await navigator.clipboard.writeText(text); setState("done"); window.setTimeout(() => setState("idle"), 1800); } catch { setState("blocked"); }
    }}>{state === "done" ? <Check size={16} /> : <Copy size={16} />}{state === "done" ? done : label}</button>
    {state === "blocked" && <small role="status">Your browser blocked copying. Select the text on the page instead.</small>}
  </>;
}

/** Connect buttons: copy the setup prompt, add to ChatGPT, add to Claude. Listing links are used once they exist. */
export function McpQuickAdd({ url, compact = false, guide = true }: { url: string; compact?: boolean; guide?: boolean }) {
  const [addressCopy, setAddressCopy] = useState<"idle" | "copied" | "blocked">("idle");
  if (!url) return <p className="mcp-quick-note">Set NEXT_PUBLIC_APP_URL to show the connection buttons.</p>;
  const links = listings();
  const chatgptHref = links.chatgpt ?? CHATGPT_PLUGINS_URL;
  const claudeHref = links.claude ?? claudeAddLink(url);
  const copyAddress = () => {
    if (!navigator.clipboard) { setAddressCopy("blocked"); return; }
    void navigator.clipboard.writeText(url).then(() => setAddressCopy("copied"), () => setAddressCopy("blocked"));
  };
  return <div className={`mcp-quick${compact ? " is-compact" : ""}`}>
    {!compact && <CopyButton className="mcp-quick-main" text={setupPrompt(url, links)} label="Copy setup prompt" done="Copied. Paste it into your AI agent" />}
    <div>
      <a href={chatgptHref} target="_blank" rel="noopener noreferrer" onClick={links.chatgpt ? undefined : copyAddress}><Image src="/codex.png" alt="" width={18} height={18} /> {links.chatgpt ? "Install SEO Studio" : "Connect to ChatGPT"}</a>
      <a href={claudeHref} target="_blank" rel="noopener noreferrer" onClick={links.claude ? undefined : copyAddress}><Image src="/claude.png" alt="" width={18} height={18} /> {links.claude ? "Install SEO Studio" : "Connect to Claude"}</a>
    </div>
    {addressCopy !== "idle" && <p className="mcp-quick-note" role="status">{addressCopy === "copied" ? "Server address copied. Paste it into the connection form if needed." : <>Copy this server address into the connection form: <code>{url}</code></>}</p>}
    {!compact && (!links.chatgpt || !links.claude) && <p className="mcp-quick-note">Until a public listing is available, connect SEO Studio through a custom MCP connection. Clicking a setup button copies the server address. In ChatGPT, choose + → Add custom MCP server; in Claude, choose + Add → Add custom connector. Paste the address if the form is empty.</p>}
    {!compact && guide && <Link className="mcp-quick-guide" href="/doc">Setup guide <ArrowRight size={15} aria-hidden="true" /></Link>}
  </div>;
}
