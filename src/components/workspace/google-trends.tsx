"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { axisMax, spacedTicks } from "@/components/workspace/trend-explorer";
import { readJson } from "@/lib/read-json";
import type { GoogleTrend, Metric } from "@/lib/seo/google-trends";

const COLORS = ["#5b5bd6", "#2cbf8f", "#a06ee8", "#e8a100", "#ef5f5f", "#4b8be8", "#d94fc4", "#58a832", "#0f8a8a", "#9a6a3a", "#6f7785", "#c2410c"];
const day = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const compact = (value: number) => new Intl.NumberFormat("en", { notation: Math.abs(value) >= 10000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(value);
function show(value: number | null, format: Metric["format"]) {
  if (value === null) return "—";
  if (format === "seconds") return value >= 60 ? `${Math.floor(value / 60)}m ${Math.round(value % 60)}s` : `${Math.round(value)}s`;
  if (format === "percent") return `${value.toFixed(1)}%`;
  if (format === "ratio") return value.toFixed(2);
  if (format === "position") return value.toFixed(1);
  return compact(value);
}

function Chart({ dates, lines, label }: { dates: string[]; lines: Array<{ name: string; color: string; values: Array<number | null> }>; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(720);
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => setW(Math.max(240, Math.round(entries[0].contentRect.width))));
    observer.observe(box.current); return () => observer.disconnect();
  }, []);
  const H = W < 520 ? 210 : 260, L = 48, R = 14, T = 12, B = 28;
  const max = axisMax(Math.max(0, ...lines.flatMap((line) => line.values.map((value) => value ?? 0))));
  const x = (index: number) => L + (dates.length > 1 ? index / (dates.length - 1) : 0.5) * (W - L - R);
  const y = (value: number) => T + (1 - value / max) * (H - T - B);
  const count = Math.min(W < 520 ? 3 : 7, dates.length);
  const picks = [...new Set(Array.from({ length: count }, (_, i) => Math.round(i * (dates.length - 1) / Math.max(1, count - 1))))];
  return <div ref={box} className="gtrend-chart"><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label} by day`}>
    {[0, 0.25, 0.5, 0.75, 1].map((f) => <g key={f}><line className="chart-grid" x1={L} x2={W - R} y1={T + f * (H - T - B)} y2={T + f * (H - T - B)} /><text className="chart-axis" x={L - 6} y={T + f * (H - T - B) + 3} textAnchor="end">{compact((1 - f) * max)}</text></g>)}
    {spacedTicks(picks, x, (index) => day(dates[index])).map((index) => <text key={index} className="chart-axis" x={x(index)} y={H - 8} textAnchor={index === 0 ? "start" : index === dates.length - 1 ? "end" : "middle"}>{day(dates[index])}</text>)}
    {lines.map((line) => <g key={line.name} style={{ color: line.color }}>
      {/* Days without a value leave a gap instead of being drawn as zero. */}
      <path fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" d={line.values.map((value, i) => (value === null ? "" : `${i && line.values[i - 1] !== null ? "L" : "M"}${x(i)} ${y(value)}`)).join(" ")} />
      {line.values.map((value, i) => (value === null ? null : <circle key={i} cx={x(i)} cy={y(value)} r={(i === 0 || line.values[i - 1] === null) && (line.values[i + 1] ?? null) === null ? 3 : 5} fill="currentColor" className="gtrend-dot"><title>{`${line.name} · ${day(dates[i])}: ${compact(Math.round(value * 100) / 100)}`}</title></circle>))}
    </g>)}
  </svg></div>;
}

type Property = { id: string; name: string };
type ConnectionStatus = "connected" | "disconnected" | "reconnect_required";
type Props = { domain: string; source: "analytics" | "search"; country: string; startDate: string; endDate: string; defaultProperty?: string; canConnect: boolean };

/** Metric cards and a daily chart read live from Google for the chosen market and dates. */
/** "▲ 12.9% vs previous period"; position shows places moved, since a percent of a rank means little. */
function changeText(item: { key: string; change: number | null; value?: number | null; previous?: number | null }) {
  if (item.change === null) return "No earlier data";
  if (item.key === "position" && typeof item.value === "number" && typeof item.previous === "number") {
    const moved = Math.round((item.previous - item.value) * 10) / 10;
    return moved === 0 ? "Same position" : `${moved > 0 ? "▲" : "▼"} ${Math.abs(moved)} ${moved > 0 ? "better" : "worse"} vs previous`;
  }
  const rounded = Math.round(item.change * 10) / 10;
  return rounded === 0 ? "No change" : `${rounded > 0 ? "▲" : "▼"} ${Math.abs(rounded)}% vs previous`;
}

export function GoogleTrends({ domain, source, country, startDate, endDate, defaultProperty, canConnect }: Props) {
  const base = `/api/sites/${encodeURIComponent(domain)}`;
  const [properties, setProperties] = useState<Property[] | null>(null);
  const [property, setProperty] = useState("");
  const [result, setResult] = useState<{ key: string; data?: GoogleTrend; error?: string } | null>(null);
  const [metricKey, setMetricKey] = useState("");
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const [listError, setListError] = useState("");
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus | null>(null);
  const [attempt, setAttempt] = useState(0);
  const storageKey = `google-property:${source}:${domain}`;

  useEffect(() => {
    let active = true;
    const service = source === "analytics" ? "analytics" : "search_console";
    const load = async () => {
      const statusResponse = await fetch(`/api/integrations/google/status?domain=${encodeURIComponent(domain)}&service=${service}${canConnect ? "&verify=1" : ""}`, { cache: "no-store" });
      const statusData = await readJson(statusResponse);
      if (!statusResponse.ok) throw new Error(statusData.error || "Could not verify the Google connection.");
      const connection = (statusData.services as Array<{ service: string; status: ConnectionStatus; checkFailed?: boolean }> | undefined)?.find((item) => item.service === service);
      if (!connection || connection.checkFailed) throw new Error(`Could not verify ${source === "analytics" ? "Google Analytics" : "Search Console"} right now.`);
      if (!active) return;
      setConnectionStatus(connection.status);
      if (connection.status !== "connected") return;
      const response = await fetch(`${base}/${source === "analytics" ? "analytics" : "search-console"}`, { cache: "no-store" });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "Google properties could not be listed.");
      const list: Property[] = source === "analytics"
        ? ((data.properties || []) as Array<{ property: string; displayName: string }>).map((item) => ({ id: item.property, name: item.displayName }))
        : ((data.properties || []) as Array<{ siteUrl: string }>).map((item) => ({ id: item.siteUrl, name: item.siteUrl }));
      if (!active) return;
      let saved = "";
      try { saved = localStorage.getItem(storageKey) || ""; } catch {}
      // With several Analytics properties and no earlier choice, ask: guessing could show another website's traffic.
      const chosen = [saved, defaultProperty].find((id) => list.some((item) => item.id === id)) || (list.length === 1 || source === "search" ? list[0]?.id : "");
      setProperties(list); setProperty(chosen || "");
    };
    void load().catch((caught) => { if (active) setListError(caught instanceof Error ? caught.message : "Google properties could not be listed."); });
    return () => { active = false; };
  }, [base, domain, source, storageKey, defaultProperty, canConnect, attempt]);

  const key = `${property}|${country}|${startDate}|${endDate}|${attempt}`;
  useEffect(() => {
    if (!property) return;
    const controller = new AbortController();
    fetch(`${base}/google-trends`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source, property, country, startDate, endDate }), signal: controller.signal })
      .then(async (response) => {
        const data = await readJson(response);
        setResult(response.ok ? { key, data: data as unknown as GoogleTrend } : { key, error: data.error || "Google data could not be loaded." });
      })
      .catch(() => { if (!controller.signal.aborted) setResult({ key, error: "Could not reach the server." }); });
    return () => controller.abort();
  }, [base, source, property, country, startDate, endDate, key]);

  const name = source === "analytics" ? "Google Analytics" : "Search Console";
  const connectHref = `/api/integrations/google/${source === "analytics" ? "analytics" : "search_console"}/authorize?domain=${encodeURIComponent(domain)}`;
  const connectionAction = () => canConnect
    ? <a href={connectHref}>{connectionStatus === "disconnected" ? "Connect" : "Reconnect"} {name} directly for {domain}</a>
    : <Link href="/dashboard/integrations">Ask an integration manager to connect {name}</Link>;
  const retry = () => { setProperties(null); setProperty(""); setConnectionStatus(null); setListError(""); setResult(null); setAttempt((value) => value + 1); };
  const connectionError = (error: string) => /not connected|sign-in has expired|reconnect .* to continue/i.test(error);
  if (listError) return <div className="gtrend-note" role="alert"><p>{listError}</p><p>{connectionError(listError) ? connectionAction() : <button type="button" onClick={retry}>Try again</button>}</p></div>;
  if (connectionStatus === "disconnected" || connectionStatus === "reconnect_required") return <div className="gtrend-note" role="alert"><p>{name} {connectionStatus === "reconnect_required" ? "needs to be reconnected" : "is not connected"} for {domain}.</p><p>{connectionAction()}</p></div>;
  if (!properties) return <p className="gtrend-note" role="status">Connecting to {name}…</p>;
  if (!properties.length) return <p className="gtrend-note">The connected Google account has no {name} property for {domain}. Add a property or use an account that can access it. {connectionAction()}</p>;

  const current = result?.key === key ? result : null;
  const data = current?.data;
  const metric = data?.metrics.find((item) => item.key === metricKey) ?? data?.metrics[0];
  const colored = (data?.series ?? []).map((series, index) => ({ ...series, color: COLORS[index % COLORS.length] }));
  return <div className="gtrend">
    {(properties.length > 1 || !property) && <label className="gtrend-property">Property<select value={property} onChange={(event) => { setProperty(event.target.value); try { localStorage.setItem(storageKey, event.target.value); } catch {} }}>
      {!property && <option value="">Choose the property for this website</option>}
      {properties.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select></label>}
    {property && !current && <p className="gtrend-note" role="status">Loading {name} data…</p>}
    {current?.error && <div className="gtrend-note" role="alert"><p>{current.error}</p>{connectionError(current.error) ? connectionAction() : <button type="button" onClick={retry}>Try again</button>}</div>}
    {data && metric && <>
      <div className="gtrend-cards">{data.metrics.map((item) => {
        const good = item.change === null || item.change === 0 ? "" : (item.change > 0) !== Boolean(item.lowerIsBetter) ? "is-up" : "is-down";
        return <button type="button" key={item.key} aria-pressed={item.key === metric.key} onClick={() => setMetricKey(item.key)}><span>{item.label}</span><b>{show(item.value, item.format)}</b><em className={good}>{changeText(item)}</em></button>;
      })}</div>
      {!colored.length ? <p className="gtrend-note">Google reported no data for this market and these dates.</p> : <>
        {source === "analytics" && <div className="gtrend-legend" role="group" aria-label="Channels">{colored.map((series) => <label key={series.name}><input type="checkbox" checked={!hidden[series.name]} onChange={() => setHidden((value) => ({ ...value, [series.name]: !value[series.name] }))} style={{ accentColor: series.color }} />{series.name}</label>)}</div>}
        <Chart label={metric.label} dates={data.dates} lines={colored.filter((series) => !hidden[series.name]).map((series) => ({ name: series.name, color: series.color, values: series.values[metric.key] ?? [] }))} />
      </>}
      <p className="gtrend-foot">Live from {name}. Changes compare with the previous period of the same length.{data.truncated ? " Google returned more rows than the chart can show, so choose a shorter period." : ""}</p>
    </>}
  </div>;
}
