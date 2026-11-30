"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

export type ExplorerPoint = { t: number; label: string; value: number };
export type ExplorerSeries = { key: string; label: string; color: string; axis: "left" | "right"; defaultOn: boolean; points: ExplorerPoint[] };
export type ExplorerTab = { key: string; label: string; series: ExplorerSeries[]; emptyText: string; emptyHref?: string; emptyLabel?: string };
const nf = (value: number) => new Intl.NumberFormat("en", { notation: Math.abs(value) >= 10000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(value);
function niceMax(value: number) {
  if (value <= 0) return 4;
  const power = 10 ** Math.floor(Math.log10(value));
  return ([1, 2, 5, 10].find((m) => value <= m * power) ?? 10) * power;
}
const day = (t: number) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Each selected metric has its own labelled scale. Missing observations are never filled with zero. */
export function TrendExplorer({ tabs, hideTabs = false }: { tabs: ExplorerTab[]; hideTabs?: boolean }) {
  const first = tabs.find((tab) => tab.series.some((s) => s.points.length)) ?? tabs[0];
  const [tabKey, setTabKey] = useState(first?.key);
  const tab = tabs.find((item) => item.key === tabKey) ?? tabs[0];
  const [chartType, setChartType] = useState("line");
  const [range, setRange] = useState("all");
  const [off, setOff] = useState<Record<string, boolean>>({});
  const latestTime = Math.max(0, ...(tab?.series ?? []).flatMap((s) => s.points.map((p) => Number.isFinite(p.t) ? p.t : 0)));
  const cutoff = range === "all" ? -Infinity : latestTime - (Number(range) - 1) * 86400000;
  const series = (tab?.series ?? []).map((s) => ({ ...s, points: [...new Map(s.points.filter((p) => Number.isFinite(p.t) && Number.isFinite(p.value) && p.t >= cutoff).map((p) => [p.t, p])).values()].sort((a, b) => a.t - b.t) }));
  const visible = series.filter((s) => s.points.length && (off[`${tab.key}:${s.key}`] ?? !s.defaultOn) === false).slice(0, 2).map((s, i) => ({ ...s, axis: i === 0 ? "left" as const : "right" as const }));
  const hasData = series.some((s) => s.points.length);
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(720);
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => setW(Math.max(240, Math.round(entries[0].contentRect.width))));
    observer.observe(box.current); return () => observer.disconnect();
  }, []);
  if (!tab) return null;
  const H = W < 520 ? 210 : 250, L = 45, R = 45, T = 14, B = 30;
  const times = visible.flatMap((s) => s.points.map((p) => p.t));
  const tMin = Math.min(...times), tMax = Math.max(...times);
  const single = times.length > 0 && tMin === tMax;
  const x = (t: number) => L + ((t - tMin) / (tMax - tMin || 1)) * (W - L - R);
  const maxes = Object.fromEntries(visible.map((s) => [s.axis, niceMax(Math.max(4, ...s.points.map((p) => p.value)))]));
  const y = (value: number, axis: string) => T + (1 - value / maxes[axis]) * (H - T - B);
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const uniqueTimes = [...new Set(times)].sort((a, b) => a - b);
  const tickCount = W < 480 ? 3 : 5;
  const xTicks = [...new Set(Array.from({ length: Math.min(tickCount, uniqueTimes.length) }, (_, i) => uniqueTimes[Math.round(i * (uniqueTimes.length - 1) / (Math.min(tickCount, uniqueTimes.length) - 1))]))];
  return <div className="trend-explorer" ref={box}>
    {!hideTabs && tabs.length > 1 && <div className="trend-tabs" role="group" aria-label="Chart data source">{tabs.map((item) => <button key={item.key} type="button" aria-pressed={item.key === tab.key} className={item.key === tab.key ? "is-current" : ""} onClick={() => setTabKey(item.key)}>{item.label}</button>)}</div>}
    {!hasData ? <p className="trend-empty">{tab.emptyText}{tab.emptyHref && tab.emptyLabel ? <> <Link href={tab.emptyHref}>{tab.emptyLabel}</Link></> : null}</p> : <>
      <div className="trend-display-controls"><label><span>Chart type</span><select value={chartType} onChange={(e) => setChartType(e.target.value)}><option value="line">Line</option><option value="area">Area</option><option value="bar">Columns</option></select></label><label><span>Date range</span><select value={range} onChange={(e) => setRange(e.target.value)}><option value="all">All available dates</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last 12 months</option></select></label></div>
      <div className="trend-legend">{series.map((s) => { const id = `${tab.key}:${s.key}`; const on = visible.some((v) => v.key === s.key); return <label key={s.key} className={s.points.length ? "" : "is-disabled"}><input type="checkbox" checked={on} disabled={!s.points.length || (!on && visible.length >= 2)} onChange={() => setOff((current) => ({ ...current, [id]: on }))} /><i style={{ background: s.color }} />{s.label}{!s.points.length && <small> · no data</small>}</label>; })}</div>
      <p className="trend-helper">Select up to two metrics. {visible.map((s) => `${s.label} uses the ${s.axis} axis`).join(" · ")}</p>
      {visible.length === 0 ? <p className="trend-empty">Choose a metric above to see its history.</p> : single ? <div className="trend-single"><div><strong>One observation · {day(tMin)}</strong><p>A trend appears once this source has observations on two or more dates.</p></div>{visible.map((s) => <div key={s.key}><span>{s.label}</span><b style={{ color: s.color }}>{nf(s.points[0].value)}</b></div>)}</div> : <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${tab.label} history. ${visible.map((s) => `${s.label}, ${s.points.length} observations, ${s.axis} axis`).join(". ")}`}>
        {ticks.map((f) => <g key={f}><line className="chart-grid" x1={L} x2={W - R} y1={T + f * (H - T - B)} y2={T + f * (H - T - B)} /><text className="chart-axis" x={L - 6} y={T + f * (H - T - B) + 3} textAnchor="end">{nf((1 - f) * maxes.left)}</text>{maxes.right !== undefined && <text className="chart-axis" x={W - R + 6} y={T + f * (H - T - B) + 3} textAnchor="start">{nf((1 - f) * maxes.right)}</text>}</g>)}
        {xTicks.map((t, i) => <text key={t} className="chart-axis" x={x(t)} y={H - 8} textAnchor={i === 0 ? "start" : i === xTicks.length - 1 ? "end" : "middle"}>{day(t)}</text>)}
        {visible.map((s, si) => <g key={s.key} style={{ color: s.color }}>
          {chartType === "area" && s.points.length > 1 && <polygon points={`${x(s.points[0].t)},${H - B} ${s.points.map((p) => `${x(p.t)},${y(p.value, s.axis)}`).join(" ")} ${x(s.points.at(-1)!.t)},${H - B}`} fill="currentColor" opacity=".12" />}
          {chartType !== "bar" && s.points.length > 1 && <polyline points={s.points.map((p) => `${x(p.t)},${y(p.value, s.axis)}`).join(" ")} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
          {s.points.map((p) => { const width = Math.max(1, Math.min(20, (W - L - R) / uniqueTimes.length / (visible.length + 1))); return chartType === "bar" ? <rect key={p.t} x={x(p.t) + (si - visible.length / 2) * width} y={y(p.value, s.axis)} width={width} height={H - B - y(p.value, s.axis)} fill="currentColor"><title>{`${s.label}, ${p.label}: ${p.value}`}</title></rect> : <circle key={p.t} cx={x(p.t)} cy={y(p.value, s.axis)} r="3" fill="currentColor"><title>{`${s.label}, ${p.label}: ${p.value}`}</title></circle>; })}
        </g>)}
      </svg>}
      {visible.length > 0 && <details className="trend-data"><summary>View chart data</summary><div className="research-table-wrap" tabIndex={0}><table className="research-table"><thead><tr><th>Date</th>{visible.map((s) => <th key={s.key}>{s.label}</th>)}</tr></thead><tbody>{uniqueTimes.map((t) => <tr key={t}><td>{new Date(t).toISOString().slice(0, 10)}</td>{visible.map((s) => <td key={s.key}>{s.points.find((p) => p.t === t)?.value ?? "—"}</td>)}</tr>)}</tbody></table></div></details>}
    </>}
  </div>;
}
