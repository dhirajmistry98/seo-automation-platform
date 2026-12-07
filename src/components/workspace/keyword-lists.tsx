"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { readJson } from "@/lib/read-json";
import { keywordsCsv, type SavedKeyword } from "@/lib/seo/keyword-lists";
import { clusterQueries } from "@/lib/seo/keyword-strategy";

type Row = SavedKeyword & { key: string };

export function KeywordLists({ domain }: { domain: string }) {
  const endpoint = `/api/sites/${encodeURIComponent(domain)}/keyword-lists`;
  const [rows, setRows] = useState<Row[] | null>(null);
  const [keywords, setKeywords] = useState(""), [tags, setTags] = useState(""), [filter, setFilter] = useState("");
  const [editing, setEditing] = useState<Row & { tagText: string } | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [grouped, setGrouped] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch(endpoint, { signal });
    const data = await readJson(response);
    if (!response.ok) throw new Error(data.error || "Could not load your keywords.");
    return data.keywords as Row[];
  }, [endpoint]);
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(setRows, (caught) => { if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "Could not load your keywords."); });
    return () => controller.abort();
  }, [load]);

  async function send(body: Record<string, unknown>) {
    setBusy(true); setError("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "Could not save.");
      setRows(await load()); return true;
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not reach the server."); return false; }
    finally { setBusy(false); }
  }
  async function add(event: FormEvent) { event.preventDefault(); if (await send({ action: "add", keywords, tags })) setKeywords(""); }
  async function saveEdit(event: FormEvent) { event.preventDefault(); if (editing && await send({ action: "update", key: editing.key, tags: editing.tagText, note: editing.note })) setEditing(null); }
  function download() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([keywordsCsv(shown)], { type: "text/csv" }));
    link.download = `${domain}-keywords.csv`; link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  const allTags = [...new Set((rows ?? []).flatMap((row) => row.tags))].sort();
  const active = allTags.includes(filter) ? filter : "";
  const shown = (rows ?? []).filter((row) => !active || row.tags.includes(active));

  return <section className="workspace-panel gin" aria-label="Keyword lists">
    <form onSubmit={add}>
      <textarea className="gin-area" rows={4} maxLength={4000} value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder={"One keyword per line (up to 50 at a time)"} aria-label="Keywords to save" />
      <div className="gin-filters"><label className="is-long">Tags (optional, separated by commas)<input value={tags} onChange={(e) => setTags(e.target.value)} maxLength={250} placeholder="blog, priority" /></label><button type="submit" disabled={busy || !keywords.trim()}>{busy ? "Saving…" : "Save keywords"}</button></div>
    </form>
    {error && <p role="alert" className="gin-error">{error}</p>}
    {rows === null ? !error && <p className="gin-empty">Loading…</p> : !rows.length ? <div className="gin-start"><strong>No saved keywords yet</strong><p>Add the searches you want to keep an eye on.</p></div> : <>
      <div className="gin-filters kwl-bar"><label>Show tag<select value={active} onChange={(e) => setFilter(e.target.value)}><option value="">All tags</option>{allTags.map((tag) => <option key={tag}>{tag}</option>)}</select></label><button type="button" aria-pressed={grouped} onClick={() => setGrouped(!grouped)}>{grouped ? "Show as list" : "Group by topic"}</button><button type="button" onClick={download}>Download CSV ({shown.length})</button></div>
      {grouped ? <>
        <p className="gin-empty">Keywords that share most of their main words are grouped. One page can usually target a whole group.</p>
        <div className="gin-scroll"><table className="gin-table"><thead><tr><th>Topic</th><th>Keywords</th><th>Count</th></tr></thead><tbody>
          {clusterQueries(shown.map((row) => ({ query: row.keyword, clicks: 0, impressions: 0, position: 0 }))).sort((a, b) => b.queries.length - a.queries.length).map((group) => <tr key={group.topic}><td><strong>{group.topic}</strong></td><td>{group.queries.map((item) => item.query).join(", ")}</td><td>{group.queries.length}</td></tr>)}
        </tbody></table></div>
      </> : <>
      <div className="gin-scroll"><table className="gin-table"><thead><tr><th>Keyword</th><th>Tags</th><th>Note</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>
        {shown.map((row) => editing?.key === row.key ? <tr key={row.key}><td>{row.keyword}</td><td colSpan={3}><form className="gin-filters" onSubmit={saveEdit}><label>Tags<input value={editing.tagText} maxLength={250} onChange={(e) => setEditing({ ...editing, tagText: e.target.value })} /></label><label className="is-long">Note<input value={editing.note} maxLength={300} onChange={(e) => setEditing({ ...editing, note: e.target.value })} /></label><button type="submit" disabled={busy}>Save</button><button type="button" onClick={() => setEditing(null)}>Cancel</button></form></td></tr>
          : <tr key={row.key}><td>{row.keyword}</td><td>{row.tags.join(", ") || "—"}</td><td>{row.note || "—"}</td><td className="kwl-actions"><button type="button" onClick={() => setEditing({ ...row, tagText: row.tags.join(", ") })}>Edit</button><button type="button" disabled={busy} onClick={() => { if (window.confirm(`Remove “${row.keyword}”?`)) void send({ action: "delete", key: row.key }); }}>Remove</button></td></tr>)}
      </tbody></table></div>
      </>}
    </>}
  </section>;
}
