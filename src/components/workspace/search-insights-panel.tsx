"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { movements } from "@/lib/seo/search-insights";
import { RankingsDistribution, type Rankings } from "@/components/workspace/rankings-distribution";
import { COUNTRIES } from "@/lib/seo/countries";
import { defaultReportRange } from "@/lib/integrations/google-reports";
import { LineChart, RingScore } from "@/components/workspace/charts";
import { PageVitals } from "@/components/workspace/page-vitals";
import { CompetitorPositionsPanel } from "@/components/workspace/competitor-positions-panel";
import { useSavedReportAutoRefresh, WEEKLY_REPORT_REFRESH_MS } from "@/lib/use-saved-report-auto-refresh";

type Totals = { clicks: number; impressions: number; position: number | null; keywords: number; visibility: number | null };
type Period = { startDate: string; endDate: string };
type Data = {
  generatedAt?: string;
  period: Period; previousPeriod: Period; filters: { days: number; device: string; country: string };
  countries: string[]; totals: Totals; previousTotals: Totals;
  distribution: Array<{ label: string; count: number }>; previousDistribution: Array<{ label: string; count: number }>;
  trend: Array<Totals & { date: string }>; trendTruncated: boolean;
  tracked: Array<{ keyword: string; position: number | null; previous: number | null; clicks: number; impressions: number; page?: string | null; tags?: string[] }>;
  movements: ReturnType<typeof movements>;
  decay: Array<{ page: string; before: number; now: number; drop: number; positionBefore: number; positionNow: number | null }>;
  lowCtr: Array<{ query: string; position: number; impressions: number; ctr: number; typical: number; missed: number }>;
  brand: { terms: string[]; brand: Totals; nonBrand: Totals };
  landing: Array<{ page: string; clicks: number; impressions: number; position: number; analytics: { sessions: number; engagementRate: number; conversions: number } | null }>;
  analyticsRange: { startDate: string; endDate: string } | null;
  rankings?: Rankings;
};
type Vitals = { origin: string; formFactor: string; generatedAt?: string; message?: string; metrics: Array<{ id: string; label: string; unit: string; latest: number | null; rating: string | null; points: Array<{ date: string; value: number }> }> };

const TABS = ["Positions", "Competitors", "Winners & losers", "Content decay", "Low CTR", "Brand split", "Landing pages", "Field speed"] as const;
const n = (value: number) => value.toLocaleString("en-IN");
const DEVICES: Record<string, string> = { "": "All devices", MOBILE: "Mobile", DESKTOP: "Desktop", TABLET: "Tablet" };
const COUNTRY_NAMES = new Map(COUNTRIES.map(({ alpha3, name }) => [alpha3, name]));

function Table({ head, rows, empty }: { head: string[]; rows: ReactNode[][]; empty: string }) {
  if (!rows.length) return <p className="gin-empty">{empty}</p>;
  return <div className="gin-scroll"><table className="gin-table"><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody></table></div>;
}
function Stat({ label, value, before, lowerIsBetter }: { label: string; value: number | null; before: number | null; lowerIsBetter?: boolean }) {
  const change = value !== null && before !== null ? Math.round((value - before) * 10) / 10 : null;
  const good = change !== null && change !== 0 && (lowerIsBetter ? change < 0 : change > 0);
  return <article className="gin-stat"><small>{label}</small><strong>{value === null ? "—" : n(value)}</strong><em className={change ? (good ? "is-up" : "is-down") : ""}>{change === null ? "no earlier data" : change === 0 ? "no change" : `${change > 0 ? "+" : ""}${n(change)} vs previous`}</em></article>;
}

async function post<T>(domain: string, path: string, body: unknown): Promise<T> {
  const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) {
    const details = await response.json().catch(() => null);
    throw new Error(details?.error || "The report failed. Please try again.");
  }
  try {
    return await response.json();
  } catch {
    throw new Error("The server returned an unreadable report. Please try again.");
  }
}

function FieldSpeed({ domain }: { domain: string }) {
  const [vitals, setVitals] = useState<Vitals | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/sites/${encodeURIComponent(domain)}/field-data`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Saved field data could not be loaded.");
        if (payload.result) setVitals(payload.result as Vitals);
      })
      .catch((caught) => { if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "Saved field data could not be loaded."); });
    return () => controller.abort();
  }, [domain]);

  async function load(factor: string, refresh = false) {
    if (loading) return;
    setLoading(factor);
    setError("");
    try {
      if (!refresh) {
        const cached = await fetch(`/api/sites/${encodeURIComponent(domain)}/field-data?formFactor=${factor}`, { cache: "no-store" });
        const saved = await cached.json();
        if (cached.ok && saved.result) {
          setVitals(saved.result as Vitals);
          return;
        }
      }
      setVitals(await post<Vitals>(domain, "field-data", { formFactor: factor }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load field data.");
    } finally {
      setLoading(null);
    }
  }

  async function refreshSaved() {
    if (!vitals?.formFactor || loading) return;
    await load(vitals.formFactor, true);
  }

  useSavedReportAutoRefresh(vitals?.generatedAt, refreshSaved, WEEKLY_REPORT_REFRESH_MS);

  return <>
    <p className="gin-empty">Weekly 75th-percentile measurements from real Chrome visitors. Saved device reports refresh weekly after your first load.</p>
    <div className="gin-tabs gin-devices" role="group" aria-label="Field speed device">
      {(["PHONE", "DESKTOP"] as const).map((factor) => <button type="button" key={factor}
        aria-pressed={vitals?.formFactor === factor} disabled={!!loading} onClick={() => void load(factor, vitals?.formFactor === factor)}>
        {loading === factor ? "Loading…" : vitals?.formFactor === factor ? factor === "PHONE" ? "Refresh phone data" : "Refresh desktop data" : vitals ? factor === "PHONE" ? "Phone" : "Desktop" : factor === "PHONE" ? "Load phone data" : "Load desktop data"}
      </button>)}
    </div>
    {error && <p role="alert" className="gin-error">{error}</p>}
    {vitals && <p role="status" className="gin-empty">{vitals.formFactor === "PHONE" ? "Phone" : "Desktop"} · {vitals.origin}{vitals.generatedAt && ` · Last loaded ${new Date(vitals.generatedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}`}{vitals.message && ` · ${vitals.message}`}</p>}
    <div className="gin-grid">{vitals?.metrics.map((metric) => <article key={metric.id} className="gin-card"><h3>{metric.label}</h3><p><strong>{metric.latest === null ? "—" : `${metric.latest}${metric.unit}`}</strong> {metric.rating && <em className={metric.rating === "good" ? "is-up" : "is-down"}>{metric.rating}</em>}</p><LineChart points={metric.points.map((p) => ({ label: p.date.slice(5), value: p.value }))} label={metric.label} unit={metric.unit} /></article>)}</div>
    <PageVitals domain={domain} />
  </>;
}

function QueryChanges({ label, total, rows }: { label: string; total: number; rows: Data["movements"]["topNewQueries"] }) {
  return <details className="gin-query-changes">
    <summary>{label} ({n(total)})</summary>
    {total > rows.length && <p className="gin-empty">Showing the {rows.length} queries with the most impressions.</p>}
    <Table head={["Query", "Average position", "Clicks", "Impressions"]} empty="No queries in this group."
      rows={rows.map((row) => [row.query, row.position, n(row.clicks), n(row.impressions)])} />
  </details>;
}

export function SearchInsightsPanel({ domain, initialTab = "Positions" }: { domain: string; initialTab?: "Positions" | "Competitors" }) {
  const [days, setDays] = useState(28);
  const [country, setCountry] = useState("");
  const [device, setDevice] = useState("");
  const [tab, setTab] = useState<(typeof TABS)[number]>(initialTab);
  const [data, setData] = useState<Data | null>(null);
  const [tagFilter, setTagFilter] = useState("");
  const trackedTags = [...new Set((data?.tracked ?? []).flatMap((row) => row.tags ?? []))].sort();
  const [restoring, setRestoring] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isFieldSpeed = tab === "Field speed";
  const isCompetitors = tab === "Competitors";
  const countryOptions = data?.countries.length
    ? data.countries
    : COUNTRIES.map(({ alpha3 }) => alpha3).filter(Boolean);
  const countries = [...new Set([...countryOptions, ...(country ? [country] : [])])];
  const pendingChanges = data && (data.filters.days !== days || data.filters.device !== device || data.filters.country !== country);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/sites/${encodeURIComponent(domain)}/search-insights`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Saved position data could not be loaded.");
        const saved = payload.report as Data | null;
        if (saved) {
          setData(saved);
          setDays(saved.filters.days);
          setCountry(saved.filters.country);
          setDevice(saved.filters.device);
        }
      })
      .catch((caught) => { if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "Saved position data could not be loaded."); })
      .finally(() => { if (!controller.signal.aborted) setRestoring(false); });
    return () => controller.abort();
  }, [domain]);

  async function load() {
    if (busy || restoring) return;
    setBusy(true);
    setError("");
    try {
      if (pendingChanges) {
        const query = new URLSearchParams({ days: String(days), country, device });
        const cachedResponse = await fetch(`/api/sites/${encodeURIComponent(domain)}/search-insights?${query}`, { cache: "no-store" });
        const cachedPayload = await cachedResponse.json();
        if (cachedResponse.ok && cachedPayload.report) {
          setData(cachedPayload.report as Data);
          return;
        }
      }
      setData(await post<Data>(domain, "search-insights", { days, country, device }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not reach the server.");
    } finally {
      setBusy(false);
    }
  }

  async function refreshSaved() {
    if (!data || busy || restoring) return;
    setBusy(true);
    try {
      setData(await post<Data>(domain, "search-insights", data.filters));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not refresh saved Search Console data.");
    } finally {
      setBusy(false);
    }
  }

  const reportNeedsDateRefresh = useCallback(() =>
    Boolean(data && data.period.endDate < defaultReportRange(data.filters.days, 3).endDate),
  [data]);
  useSavedReportAutoRefresh(data?.generatedAt, refreshSaved, undefined, data ? reportNeedsDateRefresh : undefined);

  return <section className="workspace-panel gin gin-report" aria-label="Search insights">
    <div className="gin-toolbar">
      <nav className="gin-sections" aria-label="Report sections">
        <label className="gin-section-picker">Report section
          <select value={tab} onChange={(event) => setTab(TABS[event.target.selectedIndex])}>
            {TABS.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        <div className="gin-tabs">{TABS.map((item) => <button type="button" key={item}
          aria-pressed={tab === item} onClick={() => setTab(item)}>{item}</button>)}</div>
        <button type="button" className="gin-competitor-shortcut" aria-pressed={isCompetitors} onClick={() => setTab("Competitors")}>Competitors</button>
      </nav>
      {!isFieldSpeed && !isCompetitors && <form className="gin-filters" onSubmit={(event) => { event.preventDefault(); void load(); }}>
        <label>Period<select value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={7}>Last 7 days</option><option value={28}>Last 28 days</option><option value={90}>Last 90 days</option></select></label>
        <label>Device<select value={device} onChange={(e) => setDevice(e.target.value)}>
          {Object.entries(DEVICES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Country<select value={country} onChange={(e) => setCountry(e.target.value)}>
          <option value="">All countries</option>{countries.map((code) => <option key={code} value={code}>{COUNTRY_NAMES.get(code.toUpperCase()) ?? code.toUpperCase()}</option>)}
        </select></label>
        <button type="submit" disabled={busy || restoring}>{busy || restoring ? "Loading…" : data ? pendingChanges ? "Show report" : "Refresh report" : "Run report"}</button>
      </form>}
    </div>
    {isFieldSpeed && <FieldSpeed domain={domain} />}
    {isCompetitors && <CompetitorPositionsPanel domain={domain} />}
    {!isFieldSpeed && !isCompetitors && <>
      {error && <p role="alert" className="gin-error">{error}{/reconnect/i.test(error) && <> <a href={`/api/integrations/google/search_console/authorize?domain=${encodeURIComponent(domain)}`}>Reconnect Search Console</a></>}</p>}
      {restoring && !data ? <p className="gin-empty" role="status">Loading your saved position report…</p> : !data ? <div className="gin-start"><strong>No report saved yet</strong><p>Run this report once. Your latest filters and results will be saved for your next visit.</p></div> : <>
        <p className="gin-empty" role="status">
          {data.period.startDate} to {data.period.endDate} · {DEVICES[data.filters.device]} · {data.filters.country.toUpperCase() || "All countries"}<br />
          Compared with {data.previousPeriod.startDate} to {data.previousPeriod.endDate}.
          {data.generatedAt && ` Last loaded ${new Date(data.generatedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}. Refreshes when the reporting date advances or this saved report is over 24 hours old.`}
          {pendingChanges && " Select Show report to load saved data for these filters or run it once if none is saved."}
        </p>
        {tab === "Positions" && <>
          <div className="gin-grid">
            <article className="gin-stat"><small>Top-10 query impression share</small><RingScore value={data.totals.visibility} suffix="%" label="Top-10 query impression share" size={72} /><em>previous {data.previousTotals.visibility ?? "—"}{data.previousTotals.visibility === null ? "" : "%"}</em></article>
            <Stat label="Clicks" value={data.totals.clicks} before={data.previousTotals.clicks} />
            <Stat label="Impressions" value={data.totals.impressions} before={data.previousTotals.impressions} />
            <Stat label="Average position" value={data.totals.position} before={data.previousTotals.position} lowerIsBetter />
            <Stat label="Keywords" value={data.totals.keywords} before={data.previousTotals.keywords} />
          </div>
          <div className="gin-grid is-wide">
            <article className="gin-card"><LineChart points={data.trend.map((d) => ({ label: d.date.slice(5), value: d.visibility ?? 0 }))} label="Daily top-10 query share" unit="%" /></article>
            <article className="gin-card"><LineChart points={data.trend.map((d) => ({ label: d.date.slice(5), value: d.clicks }))} label="Daily clicks" /></article>
          </div>
          {data.trendTruncated && <p className="gin-empty">Your site has more data than one request returns, so the daily trend covers the first 25,000 rows.</p>}
          <RankingsDistribution labels={data.distribution.map((b) => b.label)} previous={data.previousDistribution.map((b) => b.count)} current={data.distribution.map((b) => b.count)} rankings={data.rankings} dates={[`${data.previousPeriod.startDate} to ${data.previousPeriod.endDate}`, `${data.period.startDate} to ${data.period.endDate}`]} />
          <h3>Your tracked keywords</h3>
          {trackedTags.length > 0 && <label className="gin-filter">Tag <select value={tagFilter} onChange={(event) => setTagFilter(event.target.value)}><option value="">All tags</option>{trackedTags.map((tag) => <option key={tag}>{tag}</option>)}</select></label>}
          <Table head={["Keyword", "Position", "Previous", "Clicks", "Impressions", "Ranking page", "Tags"]} empty="Add primary keywords in website settings to track them here." rows={data.tracked.filter((k) => !tagFilter || k.tags?.includes(tagFilter)).map((k) => [k.keyword, k.position ?? "Not seen", k.previous ?? "—", n(k.clicks), n(k.impressions), k.page ? <a href={k.page} target="_blank" rel="noreferrer">{k.page.replace(/^https?:\/\/[^/]+/, "") || "/"}</a> : "—", k.tags?.join(", ") || "—"])} />
        </>}
        {tab === "Winners & losers" && <>
          <p className="gin-empty">Each period includes up to 5,000 queries returned by Search Console. A query can be absent when Google withholds it or it falls outside those rows.</p>
          <QueryChanges label="Seen only this period" total={data.movements.newQueries} rows={data.movements.topNewQueries} />
          <QueryChanges label="Seen only in the previous period" total={data.movements.lostQueries} rows={data.movements.topLostQueries} />
          <p className="gin-empty">Position changes below require at least 10 impressions in both periods.</p>
          <h3>Moved up</h3><Table head={["Query", "Was", "Now", "Gain", "Impressions"]} empty="No query moved up." rows={data.movements.winners.map((m) => [m.query, m.from, m.to, <em key="c" className="is-up">+{m.change}</em>, n(m.impressions)])} />
          <h3>Moved down</h3><Table head={["Query", "Was", "Now", "Drop", "Impressions"]} empty="No query moved down." rows={data.movements.losers.map((m) => [m.query, m.from, m.to, <em key="c" className="is-down">{m.change}</em>, n(m.impressions)])} />
        </>}
        {tab === "Content decay" && <Table head={["Page", "Clicks before", "Clicks now", "Drop", "Position before → now"]} empty="No page lost 25% or more of its clicks." rows={data.decay.map((p) => [<a key="p" href={/^https?:/.test(p.page) ? p.page : undefined} target="_blank" rel="noopener noreferrer">{p.page}</a>, n(p.before), n(p.now), <em key="d" className="is-down">-{p.drop}%</em>, `${p.positionBefore} → ${p.positionNow ?? "gone"}`])} />}
        {tab === "Low CTR" && <><p className="gin-empty">Page-one queries clicked less than half as often as is typical. Improve their titles and descriptions. “Possible clicks” is an estimate.</p><Table head={["Query", "Position", "Impressions", "Your CTR", "Typical CTR", "Possible clicks"]} empty="Nothing stands out: no page-one query is far below typical." rows={data.lowCtr.map((r) => [r.query, r.position, n(r.impressions), `${r.ctr}%`, `${r.typical}%`, n(r.missed)])} /></>}
        {tab === "Brand split" && <><p className="gin-empty">Brand terms used: {data.brand.terms.join(", ") || "none"}. Google hides some rare queries, so totals can be lower than your property totals.</p><Table head={["Traffic", "Queries", "Clicks", "Impressions", "Average position"]} empty="" rows={([["Brand", data.brand.brand], ["Non-brand", data.brand.nonBrand]] as const).map(([label, t]) => [label, n(t.keywords), n(t.clicks), n(t.impressions), t.position ?? "—"])} /></>}
        {tab === "Landing pages" && <><p className="gin-empty">{data.analyticsRange ? `Analytics columns come from your latest GA4 report (${data.analyticsRange.startDate} to ${data.analyticsRange.endDate}), across all countries and devices.` : "Run a Google Analytics report in Integrations to add sessions and conversions."}</p><Table head={["Page", "Clicks", "Impressions", "Position", "Sessions", "Engaged", "Conversions"]} empty="No pages in this period." rows={data.landing.map((p) => [p.page, n(p.clicks), n(p.impressions), p.position, p.analytics ? n(p.analytics.sessions) : "—", p.analytics ? `${p.analytics.engagementRate}%` : "—", p.analytics ? n(p.analytics.conversions) : "—"])} /></>}
      </>}
    </>}
  </section>;
}
