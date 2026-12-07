"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LineChart } from "@/components/workspace/charts";
import { DataTable, type Column } from "@/components/workspace/data-table";
import { COUNTRIES } from "@/lib/seo/countries";

type Row = { key: string; clicks: number; impressions: number; position: number; ctr: number };
type Point = Row & { date: string };
type Totals = { clicks: number; impressions: number; position: number; ctr: number };
type History = {
  days: number; firstDate?: string; lastDate?: string; series: Point[]; syncedAt: string | null;
  summary: { current: Totals; previous: Totals; hasPrevious: boolean } | null;
  breakdowns: { range: { startDate: string; endDate: string }; countries: Row[]; folders: Row[]; pages: Row[]; queries: Row[] } | null;
};

const AGGREGATES = [["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"]] as const;
const PERIODS = [["28", "28 days"], ["90", "3 months"], ["365", "12 months"], ["all", "All time"]] as const;
const BREAKDOWNS = [["queries", "Queries"], ["pages", "Pages"], ["folders", "Folders"], ["countries", "Countries"]] as const;
const COUNTRY_NAMES = new Map(COUNTRIES.map(({ alpha3, name }) => [alpha3, name]));
const n = (value: number) => value.toLocaleString("en-IN");
const DAY = 86_400_000;

function Change({ now, before, lowerIsBetter, show }: { now: number; before: number; lowerIsBetter?: boolean; show: boolean }) {
  if (!show || !before) return <em>no earlier data</em>;
  const change = lowerIsBetter ? Math.round((now - before) * 10) / 10 : Math.round((now - before) / before * 1000) / 10;
  const good = lowerIsBetter ? change < 0 : change > 0;
  return <em className={change ? (good ? "is-up" : "is-down") : ""}>{change > 0 ? "+" : ""}{change}{lowerIsBetter ? "" : "%"} vs previous period</em>;
}

const metricColumns: Column<Row>[] = [
  { key: "clicks", label: "Clicks", value: (row) => row.clicks, render: (row) => n(row.clicks), numeric: true },
  { key: "impressions", label: "Impressions", value: (row) => row.impressions, render: (row) => n(row.impressions), numeric: true },
  { key: "ctr", label: "CTR", value: (row) => row.ctr, render: (row) => `${row.ctr}%`, numeric: true },
  { key: "position", label: "Position", value: (row) => row.position, render: (row) => row.position.toFixed(1), numeric: true },
];
const firstColumn = (kind: (typeof BREAKDOWNS)[number][0]): Column<Row> => ({
  key: "key", label: kind === "queries" ? "Query" : kind === "pages" ? "Page" : kind === "folders" ? "Folder" : "Country",
  value: (row) => kind === "countries" ? COUNTRY_NAMES.get(row.key.toUpperCase()) ?? row.key : row.key,
  render: kind === "pages" ? (row) => <a href={row.key} target="_blank" rel="noreferrer">{row.key.replace(/^https?:\/\/[^/]+/, "") || "/"}</a> : undefined,
});

/** Search Console history saved by us, plus country, folder, page and query tables with search, sort and paging. */
export function SearchHistory({ domain }: { domain: string }) {
  const [data, setData] = useState<History | null>(null);
  const [aggregate, setAggregate] = useState<(typeof AGGREGATES)[number][0]>("daily");
  const [period, setPeriod] = useState<(typeof PERIODS)[number][0]>("all");
  const [breakdown, setBreakdown] = useState<(typeof BREAKDOWNS)[number][0]>("queries");
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");
  const autoSynced = useRef(false);
  const base = `/api/sites/${encodeURIComponent(domain)}/search-history`;

  const load = useCallback(async () => {
    const response = await fetch(`${base}?aggregate=${aggregate}&period=${period}`, { cache: "no-store" });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "History could not be loaded.");
    setData(payload as History);
    return payload as History;
  }, [base, aggregate, period]);

  const sync = useCallback(async () => {
    setSyncing(true); setError("");
    try {
      const response = await fetch(base, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Search Console could not be read.");
      await load();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Search Console could not be read."); }
    finally { setSyncing(false); }
  }, [base, load]);

  useEffect(() => {
    let active = true;
    fetch(`${base}?aggregate=${aggregate}&period=${period}`, { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "History could not be loaded.");
        if (!active) return;
        setData(payload as History);
        // First visit, or last read over a day ago: fetch new days once.
        const loaded = payload as History;
        const stale = !loaded.syncedAt || Date.now() - Date.parse(loaded.syncedAt) > DAY;
        if (stale && !autoSynced.current) { autoSynced.current = true; void sync(); }
      })
      .catch((caught) => { if (active) setError(caught instanceof Error ? caught.message : "History could not be loaded."); });
    return () => { active = false; };
  }, [base, aggregate, period, sync]);

  const summary = data?.summary;
  const rows = data?.breakdowns?.[breakdown] ?? [];
  const label = (date: string) => aggregate === "monthly" ? date.slice(0, 7) : date.slice(5);
  return <div className="search-history">
    <div className="gin-tabs" role="group" aria-label="Group by">
      {AGGREGATES.map(([value, text]) => <button key={value} type="button" aria-pressed={aggregate === value} onClick={() => setAggregate(value)}>{text}</button>)}
      <label>Period <select value={period} onChange={(event) => setPeriod(event.target.value as typeof period)}>{PERIODS.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>
      <button type="button" onClick={sync} disabled={syncing}>{syncing ? "Reading Search Console…" : "Get new data"}</button>
    </div>
    {error && <p role="alert" className="gin-error">{error}</p>}
    {data && <p className="gin-empty" role="status">{data.days ? `${n(data.days)} days saved, ${data.firstDate} to ${data.lastDate}.` : syncing ? "Reading up to 16 months from Search Console. This takes a few seconds." : "No days saved yet."}{data.syncedAt && ` Last read ${new Date(data.syncedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}.`} Google adds late data for about three days, so the newest days are re-read each time.</p>}

    {summary && <div className="gin-stats">
      <article className="gin-stat"><small>Clicks</small><strong>{n(summary.current.clicks)}</strong><Change now={summary.current.clicks} before={summary.previous.clicks} show={summary.hasPrevious} /></article>
      <article className="gin-stat"><small>Impressions</small><strong>{n(summary.current.impressions)}</strong><Change now={summary.current.impressions} before={summary.previous.impressions} show={summary.hasPrevious} /></article>
      <article className="gin-stat"><small>Average CTR</small><strong>{summary.current.ctr}%</strong><Change now={summary.current.ctr} before={summary.previous.ctr} show={summary.hasPrevious} /></article>
      <article className="gin-stat"><small>Average position</small><strong>{summary.current.position || "—"}</strong><Change now={summary.current.position} before={summary.previous.position} lowerIsBetter show={summary.hasPrevious} /></article>
    </div>}

    {data && data.series.length > 0 && <div className="gin-grid">
      <article className="gin-card"><h3>Clicks</h3><LineChart points={data.series.map((point) => ({ label: label(point.date), value: point.clicks }))} label="Clicks" /></article>
      <article className="gin-card"><h3>Impressions</h3><LineChart points={data.series.map((point) => ({ label: label(point.date), value: point.impressions }))} label="Impressions" /></article>
    </div>}

    {data?.breakdowns && <section className="gin-card">
      <h3>Last 28 days by {BREAKDOWNS.find(([value]) => value === breakdown)?.[1].toLowerCase()}</h3>
      <p className="gin-empty">{data.breakdowns.range.startDate} to {data.breakdowns.range.endDate}. Folders add up the pages inside each top-level folder.</p>
      <div className="gin-tabs" role="group" aria-label="Breakdown">{BREAKDOWNS.map(([value, text]) => <button key={value} type="button" aria-pressed={breakdown === value} onClick={() => setBreakdown(value)}>{text} ({n(data.breakdowns![value].length)})</button>)}</div>
      <DataTable key={breakdown} rows={rows} columns={[firstColumn(breakdown), ...metricColumns]} label={BREAKDOWNS.find(([value]) => value === breakdown)![1]} defaultSort={{ key: "clicks", descending: true }} empty="Search Console has no rows for this period." />
    </section>}
  </div>;
}
