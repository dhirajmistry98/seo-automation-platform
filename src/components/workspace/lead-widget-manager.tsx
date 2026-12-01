"use client";

import { useState, type FormEvent } from "react";
import { leadsCsv, type WidgetSettings } from "@/lib/lead-widget";
import { readJson } from "@/lib/read-json";

type Lead = { id: string; createdAt: string; name: string; email: string; website: string; grade: string; score: number };

/** Settings, the embed code and the leads for the signed-in user's audit widget. */
export function LeadWidgetManager({ origin, widgetId: initialId, settings: initial, leads: initialLeads }: { origin: string; widgetId: string | null; settings: WidgetSettings; leads: Lead[] }) {
  const [widgetId, setWidgetId] = useState(initialId);
  const [settings, setSettings] = useState(initial);
  const [leads, setLeads] = useState(initialLeads);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const set = (key: keyof WidgetSettings) => (event: { target: { value: string } }) => setSettings((current) => ({ ...current, [key]: event.target.value }));
  const embed = widgetId ? `<iframe data-seo-studio src="${origin}/embed/${widgetId}" title="Free website audit" style="width:100%;max-width:760px;height:620px;border:0" loading="lazy"></iframe>\n<script src="${origin}/embed.js" async></script>` : "";

  async function post(body: Record<string, unknown>) {
    const response = await fetch("/api/lead-widget", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await readJson(response);
    if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "That did not work. Please try again.");
    return data;
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      const data = await post({ action: "save", ...settings });
      setWidgetId(String(data.widgetId)); setMessage("Saved.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not save."); }
    finally { setBusy(false); }
  }
  async function remove(id: string) {
    if (!window.confirm("Delete this lead? This cannot be undone.")) return;
    setError("");
    try { await post({ action: "delete-lead", leadId: id }); setLeads((current) => current.filter((lead) => lead.id !== id)); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Could not delete."); }
  }
  function download() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob(["﻿" + leadsCsv(leads)], { type: "text/csv;charset=utf-8" }));
    link.download = "audit-leads.csv"; link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  return <div className="gin lw">
    <form className="gin-filters" onSubmit={save}>
      <label>Name shown to visitors<input value={settings.brandName} onChange={set("brandName")} required maxLength={60} placeholder="Your agency" /></label>
      <label>Button colour<input type="color" value={settings.color} onChange={set("color")} aria-label="Button colour" /></label>
      <label>Button text (after the report)<input value={settings.ctaLabel} onChange={set("ctaLabel")} maxLength={40} /></label>
      <label className="is-long">Button address (optional)<input value={settings.ctaUrl} onChange={set("ctaUrl")} maxLength={300} placeholder="https://yoursite.com/contact" /></label>
      <button type="submit" disabled={busy}>{busy ? "Saving…" : widgetId ? "Save changes" : "Create my widget"}</button>
    </form>
    {error && <p className="gin-error" role="alert">{error}</p>}
    {message && <p className="gin-empty" role="status">{message}</p>}

    {widgetId ? <>
      <h3>Add it to your website</h3>
      <p className="gin-empty">Paste this where the audit form should appear. In WordPress, use a <b>Custom HTML</b> block. The frame resizes itself to fit the report.</p>
      <div className="lw-code"><pre><code>{embed}</code></pre><button type="button" onClick={() => { void navigator.clipboard?.writeText(embed).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800); }).catch(() => undefined); }}>{copied ? "Copied" : "Copy"}</button></div>
      <p className="gin-empty"><a href={`/embed/${widgetId}`} target="_blank" rel="noreferrer">Open the widget in a new tab</a> to try it. Test reports you run are saved as leads.</p>
    </> : <p className="gin-empty">Choose your name and colour, then create the widget to get the embed code.</p>}

    <h3>Leads ({leads.length})</h3>
    {leads.length ? <>
      <p><button type="button" className="lw-export" onClick={download}>Download as CSV</button></p>
      <div className="gin-scroll"><table className="gin-table"><thead><tr><th>Date</th><th>Name</th><th>Email</th><th>Website</th><th>Grade</th><th><span className="sr-only">Delete</span></th></tr></thead><tbody>
        {leads.map((lead) => <tr key={lead.id}><td>{new Date(lead.createdAt).toLocaleDateString("en-IN", { dateStyle: "medium" })}</td><td>{lead.name}</td><td><a href={`mailto:${lead.email}`}>{lead.email}</a></td><td>{lead.website}</td><td>{lead.grade} ({lead.score})</td><td><button type="button" className="lw-delete" onClick={() => void remove(lead.id)} aria-label={`Delete lead ${lead.email}`}>Delete</button></td></tr>)}
      </tbody></table></div>
    </> : <p className="gin-empty">No leads yet. They appear here when visitors run the audit.</p>}
    <p className="gin-empty">Visitors tick a box agreeing that you may store their details and contact them. You are responsible for how you use them. Delete leads you no longer need.</p>
  </div>;
}
