"use client";

import { useState } from "react";
import { ExternalLink, LoaderCircle, Search, Sparkles } from "lucide-react";
import { useSavedReportAutoRefresh, WEEKLY_REPORT_REFRESH_MS } from "@/lib/use-saved-report-auto-refresh";

type Competitor = { domain: string; name: string; reason: string; sharedKeywords: string[]; topPosition: number | null; sources: Array<{ title: string; url: string; keyword: string; position?: number }> };
type Report = { provider: string; query: string; fetchedAt: string; result: Competitor[] };

function safeHref(value: string) {
  try { const url = new URL(value); return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : ""; }
  catch { return ""; }
}

export function CompetitorDiscoveryCard({ domain, initialReport, canRun = false }: { domain: string; initialReport: Report | null; canRun?: boolean }) {
  const [report, setReport] = useState(initialReport);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function discover(automatic = false) {
    setLoading(true); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/research`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "competitors" }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Competitors could not be discovered.");
      setReport(data.report as Report);
      setNotice(automatic ? "Saved competitor results were automatically refreshed from live Google Search." : data.requestNotice || "Search completed.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Competitors could not be discovered."); }
    finally { setLoading(false); }
  }

  useSavedReportAutoRefresh(canRun ? report?.fetchedAt : null, () => discover(true), WEEKLY_REPORT_REFRESH_MS);

  return <section className="workspace-section competitor-discovery" aria-labelledby="competitor-discovery-title">
    <header className="competitor-discovery-header"><span><Search size={17} aria-hidden="true" /></span><div><p className="workspace-eyebrow">LIVE SEARCH</p><h2 id="competitor-discovery-title">Discover competitors</h2><p>Search Google for businesses ranking on the same saved topics as {domain}.</p></div><button type="button" onClick={() => void discover()} disabled={loading}><span>{loading ? <LoaderCircle className="site-spin" size={15} /> : <Sparkles size={15} />}</span>{loading ? "Searching…" : report ? "Search again" : "Find competitors"}</button></header>
    <p className="competitor-discovery-note">Uses your saved primary keywords, Search Console queries and crawled homepage title. After your first search, this snapshot refreshes weekly from Google Search and may use your search provider quota. Confirm each match before treating it as a direct competitor. Backlink counts require a connected backlink data provider or saved backlink imports.</p>
    {error && <p className="competitor-discovery-alert" role="alert">{error}</p>}
    {notice && <p className="competitor-discovery-success" role="status">{notice}</p>}
    {report && <>
      <div className="competitor-discovery-summary"><span>{report.result.length} domains found</span><span>{report.provider}</span><span>{new Date(report.fetchedAt).toLocaleString()}</span></div>
      {report.result.length ? <div className="competitor-discovery-list">{report.result.map((item) => <article key={item.domain}>
        <div className="competitor-discovery-identity"><strong>{item.name}</strong><a href={`https://${item.domain}`} target="_blank" rel="noopener noreferrer">{item.domain}<ExternalLink size={12} aria-hidden="true" /></a></div>
        <p>{item.reason}</p>
        <div className="competitor-discovery-metrics"><span>{item.sharedKeywords.length ? `Topics: ${item.sharedKeywords.join(", ")}` : "Found in Google Search"}</span>{item.topPosition !== null && <span>Best observed position: #{item.topPosition}</span>}</div>
        {item.sources.length > 0 && <div className="competitor-discovery-sources"><small>Evidence</small>{item.sources.slice(0, 3).map((source) => <a key={source.url} href={safeHref(source.url) || undefined} target="_blank" rel="noopener noreferrer">{source.title}{source.position ? ` · #${source.position} for “${source.keyword}”` : ` · ${source.keyword}`}<ExternalLink size={11} aria-hidden="true" /></a>)}</div>}
      </article>)}</div> : <p className="competitor-discovery-empty">No matches were returned. Add primary keywords under your website settings, connect Search Console or run a site crawl, then search again.</p>}
      <p className="competitor-discovery-query">Search topics: {report.query || "—"}</p>
    </>}
    {!report && !error && <p className="competitor-discovery-empty">No search has been run yet. Connect Search Console or add a few primary keywords to give discovery a useful starting point.</p>}
  </section>;
}
