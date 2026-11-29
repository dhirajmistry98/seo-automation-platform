"use client";

import { useEffect, useState, type ChangeEvent } from "react";
import { BATCH_SIZE, MAX_LINKS_PER_RUN, backlinksCsv, parseLinkList, summarizeBacklinks, type Backlink } from "@/lib/seo/backlinks";

const LABEL = { live: "Live", missing: "Missing", unreachable: "Could not check" } as const;

export function BacklinkChecker({ domain }: { domain: string }) {
  const [links, setLinks] = useState<Backlink[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<"all" | Backlink["status"]>("all");
  const api = `/api/sites/${encodeURIComponent(domain)}/backlinks`;

  useEffect(() => {
    let active = true;
    fetch(api).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (active) setLinks(data.links);
    }).catch(() => { if (active) setError("Saved links could not be loaded. Refresh to try again."); });
    return () => { active = false; };
  }, [api]);

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { setError("Choose a file under 5 MB."); return; }
    try { setText(await file.text()); setError(""); } catch { setError("That file could not be read."); }
  }

  async function check(urls: string[]) {
    setBusy(true); setError("");
    try {
      for (let start = 0; start < urls.length; start += BATCH_SIZE) {
        setProgress(`Checking ${start + 1} to ${Math.min(start + BATCH_SIZE, urls.length)} of ${urls.length}…`);
        const response = await fetch(api, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ urls: urls.slice(start, start + BATCH_SIZE) }) });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) { setError(data.error || "The check failed. Please try again."); return; }
        const fresh = data.links as Backlink[];
        setLinks((current) => [...fresh, ...current.filter((link) => !fresh.some((item) => item.sourceUrl === link.sourceUrl))]);
      }
    } catch { setError("Could not reach the server."); }
    finally { setBusy(false); setProgress(""); }
  }
  function start() {
    const parsed = parseLinkList(text, domain);
    if (!parsed.links.length) { setError("No links from other websites found. Each line needs a full address starting with https://"); return; }
    void check(parsed.links);
  }
  async function clear() {
    if (!window.confirm(`Delete all saved backlink results for ${domain}?`)) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(api, { method: "DELETE" });
      if (response.ok) setLinks([]); else setError("The list could not be cleared.");
    } catch { setError("Could not reach the server."); }
    finally { setBusy(false); }
  }
  function download() {
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(new Blob([backlinksCsv(links)], { type: "text/csv" })); anchor.download = `backlinks-${domain}.csv`; anchor.click();
    setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
  }

  const summary = summarizeBacklinks(links);
  const found = parseLinkList(text, domain);
  const shown = links.filter((link) => filter === "all" || link.status === filter);

  return <section className="workspace-panel gin" aria-label="Backlink checker">
    <h3>Add your links</h3>
    <ol className="gin-empty">
      <li>In <a href="https://search.google.com/search-console/links" target="_blank" rel="noopener noreferrer">Google Search Console → Links</a>, choose <strong>Export external links → Latest links</strong> and download the CSV.</li>
      <li>Or in <a href="https://www.bing.com/webmasters/backlinks" target="_blank" rel="noopener noreferrer">Bing Webmaster Tools → Backlinks</a>, download the list of linking pages.</li>
      <li>Upload the file here, or paste one page address per line.</li>
    </ol>
    <div className="gin-filters">
      <label>CSV or text file<input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" onChange={readFile} /></label>
      <label className="is-long">Linking pages<textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder="https://another-website.com/article-that-mentions-you" /></label>
      <button type="button" disabled={busy || !text.trim()} onClick={start}>{busy ? "Working…" : "Check links"}</button>
    </div>
    {text.trim() ? <p className="gin-empty">{found.links.length} links ready to check{found.total > MAX_LINKS_PER_RUN ? ` (first ${MAX_LINKS_PER_RUN} of ${found.total}; check the rest in another run)` : ""}.</p> : null}
    <p className="gin-empty" role="status">{progress}</p>
    {error && <div className="workspace-alert" role="alert">{error}</div>}

    {links.length ? <>
      <h3>Results</h3>
      <p className="gin-empty"><strong>{summary.live}</strong> live from <strong>{summary.domains.length}</strong> websites · <strong>{summary.follow}</strong> followed · <strong>{summary.missing}</strong> missing · <strong>{summary.unreachable}</strong> could not be checked</p>
      <div className="gin-filters">
        <label>Show<select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}><option value="all">All links</option><option value="live">Live</option><option value="missing">Missing</option><option value="unreachable">Could not check</option></select></label>
        <button type="button" onClick={download}>Download CSV</button>
        <button type="button" disabled={busy} onClick={() => void check(links.slice(0, MAX_LINKS_PER_RUN).map((link) => link.sourceUrl))}>Check again</button>
        <button type="button" disabled={busy} onClick={clear}>Clear list</button>
      </div>
      <div className="gin-scroll"><table className="gin-table"><thead><tr><th>Linking page</th><th>Status</th><th>Your page</th><th>Link text</th><th>Type</th></tr></thead><tbody>
        {shown.map((link) => <tr key={link.sourceUrl}>
          <td><a href={link.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">{link.sourceUrl}</a>{link.note && <small style={{ display: "block" }}>{link.note}</small>}</td>
          <td><em className={link.status === "live" ? "is-up" : "is-down"}>{LABEL[link.status]}</em></td>
          <td>{link.targetUrl || "—"}</td>
          <td>{link.anchor || "—"}</td>
          <td>{link.status !== "live" ? "—" : link.follow ? "Follow" : `Nofollow${link.rel.length ? ` (${link.rel.join(", ")})` : ""}`}</td>
        </tr>)}
      </tbody></table></div>
      {summary.domains.length > 0 && <>
        <h3>Top linking websites</h3>
        <div className="gin-scroll"><table className="gin-table"><thead><tr><th>Website</th><th>Live linking pages</th></tr></thead><tbody>{summary.domains.slice(0, 20).map(([name, total]) => <tr key={name}><td>{name}</td><td>{total}</td></tr>)}</tbody></table></div>
        <h3>Most used link text</h3>
        <div className="gin-scroll"><table className="gin-table"><thead><tr><th>Link text</th><th>Times</th></tr></thead><tbody>{summary.anchors.slice(0, 20).map(([name, total]) => <tr key={name}><td>{name}</td><td>{total}</td></tr>)}</tbody></table></div>
      </>}
      <p className="gin-empty">This checks only the pages you add; it does not discover new links. Links added by JavaScript may show as missing.</p>
    </> : null}
  </section>;
}
