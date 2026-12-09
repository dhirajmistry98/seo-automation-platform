"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Plug, X } from "lucide-react";
import { McpQuickAdd } from "./mcp-quick-add";

const KEY = "seo-studio:mcp-banner-dismissed";

/** A dismissible prompt on the overview to use SEO Studio inside Claude or ChatGPT. */
export function McpBanner({ url }: { url: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => { const timer = window.setTimeout(() => { try { setShown(localStorage.getItem(KEY) !== "1"); } catch { setShown(true); } }, 0); return () => window.clearTimeout(timer); }, []);
  if (!shown || !url) return null;
  return <section className="mcp-banner" aria-label="Use SEO Studio in Claude or ChatGPT">
    <span aria-hidden="true"><Plug size={18} /></span>
    <div><strong>Use SEO Studio in Claude or ChatGPT</strong><p>Ask questions about your own search data from the chatbot you already use. <Link href="/mcp">How it works</Link></p></div>
    <McpQuickAdd url={url} compact />
    <button type="button" className="mcp-banner-close" aria-label="Hide this" onClick={() => { try { localStorage.setItem(KEY, "1"); } catch {} setShown(false); }}><X size={16} /></button>
  </section>;
}
