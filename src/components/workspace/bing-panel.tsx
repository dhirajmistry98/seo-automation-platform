"use client";

import { useEffect, useState, type FormEvent } from "react";
import { readJson } from "@/lib/read-json";
import { useSavedReportAutoRefresh } from "@/lib/use-saved-report-auto-refresh";

type Row = { name: string; clicks: number; impressions: number; position: number | null };
type Performance = { queries: Row[]; pages: Row[]; traffic: Array<{ date: string; clicks: number; impressions: number }>; generatedAt?: string };
type Sitemaps = { sitemaps: Array<{ url: string; status: string; urls: number; crawled: string | null }>; quota: { daily: number | null; monthly: number | null } };
const n = (value: number) => value.toLocaleString("en");

function useBing(domain: string, canConnect = false) {
  const endpoint = `/api/sites/${encodeURIComponent(domain)}/bing`;
  const [status, setStatus] = useState<{ connected: boolean; siteUrl: string | null; needsReconnect?: boolean; checkFailed?: boolean } | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch(`${endpoint}${canConnect ? "?verify=1" : ""}`, { signal: controller.signal, cache: "no-store" }).then(async (response) => { const data = await readJson(response); if (!response.ok) throw new Error(data.error || "Could not check the connection."); setStatus(data); })
      .catch((caught) => { if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "Could not check the connection."); });
    return () => controller.abort();
  }, [endpoint, canConnect]);
  async function send<T>(action: string, body: Record<string, unknown> = {}): Promise<T | null> {
    setBusy(true); setError("");
    try {
      const response = await fetch(`${endpoint}?action=${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await readJson(response);
      if (!response.ok) throw new Error(response.status === 404 ? "You don’t have permission to do this on this website." : data.error || "That did not work.");
      return data as T;
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not reach the server."); return null; }
    finally { setBusy(false); }
  }
  return { status, setStatus, busy, error, send };
}

function Connect({ domain, busy, onConnect }: { domain: string; busy: boolean; onConnect: (apiKey: string) => void }) {
  const [apiKey, setApiKey] = useState("");
  return <>
    <h3>Connect Bing Webmaster Tools</h3>
    <ol className="gin-steps"><li>Sign in at <a href="https://www.bing.com/webmasters" target="_blank" rel="noopener noreferrer">Bing Webmaster Tools</a>, then add and verify {domain}.</li><li>Open <strong>Settings → API Access → API Key</strong> and generate a key.</li><li>Paste it below.</li></ol>
    <form className="gin-filters" onSubmit={(event: FormEvent) => { event.preventDefault(); onConnect(apiKey); }}>
      <label className="is-long">Bing API key<input type="password" autoComplete="off" required maxLength={128} value={apiKey} onChange={(e) => setApiKey(e.target.value)} /></label>
      <button type="submit" disabled={busy || !apiKey.trim()}>{busy ? "Connecting…" : "Connect Bing"}</button>
    </form>
    <p className="gin-empty">One key covers all your verified Bing sites. We store it encrypted and use it only for this website.</p>
  </>;
}

function Table({ title, label, rows }: { title: string; label: string; rows: Row[] }) {
  return <><h3>{title}</h3>{rows.length ? <div className="gin-scroll"><table className="gin-table"><thead><tr><th>{label}</th><th>Clicks</th><th>Impressions</th><th>Avg. position</th></tr></thead><tbody>{rows.map((row) => <tr key={row.name}><td>{row.name}</td><td>{n(row.clicks)}</td><td>{n(row.impressions)}</td><td>{row.position ?? "—"}</td></tr>)}</tbody></table></div> : <p className="gin-empty">Bing returned no data yet.</p>}</>;
}

export function BingPerformance({ domain, canConnect }: { domain: string; canConnect: boolean }) {
  const { status, setStatus, busy, error, send } = useBing(domain, canConnect);
  const [data, setData] = useState<Performance | null>(null);
  useEffect(() => {
    if (!status?.connected) return;
    let active = true;
    fetch(`/api/sites/${encodeURIComponent(domain)}/bing?action=performance`, { cache: "no-store" })
      .then(async (response) => {
        const payload = await readJson(response);
        if (response.ok && active && payload.report) setData(payload.report as Performance);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [domain, status?.connected]);
  const total = data?.traffic.reduce((sum, day) => ({ clicks: sum.clicks + day.clicks, impressions: sum.impressions + day.impressions }), { clicks: 0, impressions: 0 });
  async function connect(apiKey: string) { const result = await send<{ connected: boolean; siteUrl: string }>("connect", { apiKey }); if (result) setStatus(result); }
  async function load() { const result = await send<Performance>("performance"); if (result) setData(result); }
  async function refreshSaved() { if (!data || busy) return; const result = await send<Performance>("performance"); if (result) setData(result); }
  useSavedReportAutoRefresh(data?.generatedAt, refreshSaved);
  async function disconnect() { if (window.confirm("Disconnect Bing from this website?") && await send("disconnect")) { setData(null); setStatus({ connected: false, siteUrl: null }); } }
  return <section className="workspace-panel gin" aria-label="Bing search performance">
    {error && <p role="alert" className="gin-error">{error}</p>}
    {!status ? !error && <p className="gin-empty">Checking the connection…</p> : !status.connected ? canConnect ? <>{status.needsReconnect && <p role="status" className="gin-error">Bing rejected the saved key or this site is no longer verified. Enter a current key for a verified site.</p>}<Connect domain={domain} busy={busy} onConnect={(apiKey) => void connect(apiKey)} /></> : <p className="gin-empty">Bing is not connected. Ask a website admin to connect it.</p> : <>
      <div className="gin-filters"><p className="gin-empty">Connected to <strong>{status.siteUrl}</strong></p>
        {status.checkFailed && <p role="status" className="gin-empty">Bing could not verify the saved key right now. Try again later.</p>}
        <button type="button" disabled={busy} onClick={() => void load()}>{busy ? "Loading…" : data ? "Refresh report" : "Load report"}</button>
        <button type="button" disabled={busy} onClick={() => void disconnect()}>Disconnect</button>
      </div>
      {data && total ? <div role="status">
        <div className="gin-grid"><article className="gin-stat"><small>Clicks</small><strong>{n(total.clicks)}</strong></article><article className="gin-stat"><small>Impressions</small><strong>{n(total.impressions)}</strong></article></div>
        <p className="gin-empty">{data.traffic.length ? `Totals from ${data.traffic[0].date} to ${data.traffic[data.traffic.length - 1].date}.` : "No daily traffic yet."} Bing updates daily totals every day, and searches and pages every week. This saved report refreshes automatically after 24 hours.{data.generatedAt && ` Last loaded ${new Date(data.generatedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}.`}</p>
        <Table title="Searches" label="Search" rows={data.queries} /><Table title="Pages" label="Page" rows={data.pages} />
      </div> : <div className="gin-start"><strong>No report loaded</strong><p>Select <b>Load report</b> to read your data from Bing.</p></div>}
    </>}
  </section>;
}

export function BingSubmit({ domain, siteUrl, canConnect }: { domain: string; siteUrl: string; canConnect: boolean }) {
  const { status, busy, error, send } = useBing(domain, canConnect);
  const base = siteUrl.replace(/\/$/, "");
  const [data, setData] = useState<Sitemaps | null>(null), [sitemap, setSitemap] = useState(`${base}/sitemap.xml`), [page, setPage] = useState(""), [notice, setNotice] = useState("");
  async function load() { const result = await send<Sitemaps>("sitemaps"); if (result) setData(result); }
  async function submit(event: FormEvent, action: "submit-sitemap" | "submit-url", url: string) {
    event.preventDefault(); setNotice("");
    if (await send(action, { url })) setNotice(action === "submit-url" ? "Page sent to Bing. Indexing is not guaranteed." : "Sitemap sent to Bing.");
  }
  return <section className="workspace-panel gin" aria-label="Send sitemaps and pages to Bing">
    {error && <p role="alert" className="gin-error">{error}</p>}{notice && <p role="status" className="gin-empty">{notice}</p>}
    {!status ? !error && <p className="gin-empty">Checking the connection…</p> : !status.connected ? <div className="gin-start"><strong>{status.needsReconnect ? "Bing needs reconnection" : "Bing is not connected"}</strong><p><a href={`/dashboard/bing?site=${encodeURIComponent(domain)}`}>{status.needsReconnect ? "Enter a current key" : "Connect it"} on the Bing performance page</a> first.</p></div> : <>
      {status.checkFailed && <p role="status" className="gin-empty">Bing could not verify the saved key right now. Try again later.</p>}
      <form className="gin-filters" onSubmit={(e) => void submit(e, "submit-sitemap", sitemap)}><label className="is-long">Sitemap address<input type="url" required maxLength={500} value={sitemap} onChange={(e) => setSitemap(e.target.value)} /></label><button type="submit" disabled={busy}>Send sitemap</button></form>
      <form className="gin-filters" onSubmit={(e) => void submit(e, "submit-url", page)}><label className="is-long">New or changed page<input type="url" required maxLength={500} value={page} onChange={(e) => setPage(e.target.value)} placeholder={`${base}/new-page`} /></label><button type="submit" disabled={busy}>Send page</button></form>
      <h3>Sitemaps Bing knows</h3>
      <div className="gin-filters"><button type="button" disabled={busy} onClick={() => void load()}>{data ? "Refresh list" : "Show list and limits"}</button></div>
      {data && <><p className="gin-empty">Page submissions left: {data.quota.daily ?? "—"} today, {data.quota.monthly ?? "—"} this month.</p>{data.sitemaps.length ? <div className="gin-scroll"><table className="gin-table"><thead><tr><th>Sitemap</th><th>Status</th><th>Addresses</th><th>Last read</th></tr></thead><tbody>{data.sitemaps.map((item) => <tr key={item.url}><td>{item.url}</td><td>{item.status}</td><td>{n(item.urls)}</td><td>{item.crawled ?? "—"}</td></tr>)}</tbody></table></div> : <p className="gin-empty">None yet.</p>}</>}
    </>}
  </section>;
}
