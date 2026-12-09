"use client";
import { useState } from "react";
import { Check, Copy, Sparkles } from "lucide-react";
import { claudeAddLink, setupPrompt } from "@/lib/mcp/setup";

/** One-click ways to connect: open Claude's add-connector dialog, copy the setup prompt, or copy the address for ChatGPT. */
export function McpQuickAdd({ url, compact = false }: { url: string; compact?: boolean }) {
  const [copied, setCopied] = useState("");
  if (!url) return <p className="mcp-quick-note">Set NEXT_PUBLIC_APP_URL to show the connection buttons.</p>;
  const copy = async (text: string, label: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(label); window.setTimeout(() => setCopied(""), 1800); }
    catch { setCopied("blocked"); }
  };
  return <div className={`mcp-quick${compact ? " is-compact" : ""}`}>
    {!compact && <button type="button" className="mcp-quick-main" onClick={() => void copy(setupPrompt(url), "prompt")}>{copied === "prompt" ? <Check size={16} /> : <Copy size={16} />}{copied === "prompt" ? "Copied. Paste it into your AI agent" : "Copy setup prompt"}</button>}
    <div>
      <a href={claudeAddLink(url)} target="_blank" rel="noopener noreferrer"><Sparkles size={15} aria-hidden="true" /> Add to Claude</a>
      <button type="button" onClick={() => void copy(url, "url")}>{copied === "url" ? <Check size={15} /> : <Copy size={15} />}{copied === "url" ? "Address copied" : "Copy address for ChatGPT"}</button>
    </div>
    {copied === "blocked" && <small role="status">Your browser blocked copying. Select the address in the box below instead.</small>}
  </div>;
}
