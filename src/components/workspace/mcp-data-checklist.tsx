"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Copy } from "lucide-react";
import { readJson } from "@/lib/read-json";
import type { ChecklistItem } from "@/lib/mcp/checklist";

const STATUS = { ready: "Ready", old: "Old", missing: "Missing", optional: "Optional", unknown: "Could not check" } as const;
export const reviewPrompt = (domain: string) => `Do a full SEO review of ${domain}. Read my live Google Search Console, Analytics and Bing data with get_live_seo_data and my saved reports with get_full_seo_review. Then give me a step-by-step plan to rank higher, with the exact changes for each page. List what was not connected or missing.`;

/** Shows what the AI will find for the chosen website, and the prompt to send it. */
export function McpDataChecklist({ websites, domain, onChoose }: { websites: string[]; domain: string; onChoose: (domain: string) => void }) {
  const [result, setResult] = useState<{ domain: string; items?: ChecklistItem[]; verified?: boolean; error?: string } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!domain) return;
    const controller = new AbortController();
    fetch(`/api/mcp/data?domain=${encodeURIComponent(domain)}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await readJson(response);
        setResult(response.ok ? { domain, items: data.items as unknown as ChecklistItem[], verified: Boolean(data.verified) } : { domain, error: typeof data.error === "string" ? data.error : "Could not check your data." });
      })
      .catch(() => { if (!controller.signal.aborted) setResult({ domain, error: "Could not reach the server." }); });
    return () => controller.abort();
  }, [domain]);

  if (!websites.length) return <div className="mcp-step"><h3>Add your website</h3><p>The AI can only read websites added to SEO Studio. <Link href="/dashboard/websites">Add a website</Link></p></div>;
  const current = result?.domain === domain ? result : null;
  const ready = current?.items?.filter((item) => item.status === "ready").length ?? 0;
  const expected = current?.items?.filter((item) => item.status !== "optional").length ?? 0;

  return <div className="mcp-step">
    <h3>What the AI will find</h3>
    <label className="mcp-site">Website<select value={domain} onChange={(event) => onChoose(event.target.value)}>{websites.map((item) => <option key={item}>{item}</option>)}</select></label>
    {websites.length === 1 && <p className="mcp-note">Only websites added here are visible to the AI. <Link href="/dashboard/websites">Add another website</Link></p>}
    {!current && <p role="status">Checking your data…</p>}
    {current?.error && <p role="alert">{current.error}</p>}
    {current?.items && <>
      <p><b>{ready} of {expected}</b> kinds of data are ready.{current.verified ? "" : " Verify ownership to run audits."}</p>
      <ul className="mcp-checklist">{current.items.map((item) => <li key={item.area}>
        <span className="mcp-state" data-status={item.status}>{STATUS[item.status]}</span>
        <div><b>{item.label}</b><small>{item.status === "missing" || item.status === "optional" ? item.howToGet : item.status === "unknown" ? "Try again shortly." : `${item.total} saved${item.newest ? ` · newest ${new Date(item.newest).toLocaleDateString("en-IN", { dateStyle: "medium" })}` : ""}`}</small></div>
        {item.status !== "ready" && <Link href={item.href}>{item.status === "old" ? "Update" : "Open"}</Link>}
      </li>)}</ul>
    </>}
    <h3>Ask your AI</h3>
    <div className="mcp-guide-code"><pre><code>{reviewPrompt(domain)}</code></pre><button type="button" aria-label="Copy prompt" onClick={() => { void navigator.clipboard?.writeText(reviewPrompt(domain)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); }).catch(() => undefined); }}>{copied ? <Check size={14} /> : <Copy size={14} />}</button></div>
  </div>;
}
