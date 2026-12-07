"use client";

import { useEffect, useState } from "react";

type Rating = "good" | "needs improvement" | "poor";
type PageRow = { url: string; level: "page" | "none"; vitals: Record<string, { p75: number; rating: Rating }>; passes: boolean | null };
type Result = { formFactor: string; pages: PageRow[]; summary: { passing: number; failing: number; noData: number }; generatedAt: string };

const COLUMNS = [
  { id: "largest_contentful_paint", label: "LCP", format: (v: number) => `${(v / 1000).toFixed(1)} s` },
  { id: "interaction_to_next_paint", label: "INP", format: (v: number) => `${Math.round(v)} ms` },
  { id: "cumulative_layout_shift", label: "CLS", format: (v: number) => v.toFixed(2) },
];
const path = (url: string) => { try { const u = new URL(url); return `${u.pathname}${u.search}` || "/"; } catch { return url; } };

/** Core Web Vitals for every page of the latest audit, from real Chrome visitors. */
export function PageVitals({ domain }: { domain: string }) {
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [formFactor, setFormFactor] = useState<"PHONE" | "DESKTOP">("PHONE");
  const endpoint = `/api/sites/${encodeURIComponent(domain)}/core-web-vitals`;

  useEffect(() => {
    let active = true;
    fetch(`${endpoint}?formFactor=${formFactor}`, { cache: "no-store" }).then((r) => r.json()).then((data) => { if (active) setResult(data.result ?? null); }).catch(() => undefined);
    return () => { active = false; };
  }, [endpoint, formFactor]);

  async function check() {
    setBusy(true); setError("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ formFactor }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "The check failed. Please try again.");
      setResult(data as Result);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "The check failed."); }
    finally { setBusy(false); }
  }

  const rows = [...(result?.pages ?? [])].sort((a, b) => Number(a.passes ?? 2) - Number(b.passes ?? 2));
  return <section className="gin-card page-vitals">
    <h3>Core Web Vitals by page</h3>
    <p className="gin-empty">Real Chrome visitors, last 28 days, for the pages in your latest audit (up to 50). A page passes when every vital with data is good. Pages with few visitors have no data; Google does not publish figures for them.</p>
    <div className="gin-tabs gin-devices" role="group" aria-label="Device">
      {(["PHONE", "DESKTOP"] as const).map((factor) => <button key={factor} type="button" aria-pressed={formFactor === factor} onClick={() => setFormFactor(factor)}>{factor === "PHONE" ? "Phone" : "Desktop"}</button>)}
      <button type="button" disabled={busy} onClick={check}>{busy ? "Checking pages…" : result ? "Check again" : "Check all pages"}</button>
    </div>
    {error && <p role="alert" className="gin-error">{error}</p>}
    {result && <>
      <p role="status" className="gin-empty"><b>{result.summary.passing}</b> passing · <b>{result.summary.failing}</b> failing · <b>{result.summary.noData}</b> without enough visitors · checked {new Date(result.generatedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</p>
      <div className="gin-scroll"><table className="gin-table">
        <thead><tr><th>Page</th>{COLUMNS.map((column) => <th key={column.id}>{column.label}</th>)}<th>Result</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.url}>
          <td><a href={row.url} target="_blank" rel="noreferrer">{path(row.url)}</a></td>
          {COLUMNS.map((column) => { const value = row.vitals[column.id]; return <td key={column.id}>{value ? <span className={value.rating === "good" ? "is-up" : "is-down"} title={value.rating}>{column.format(value.p75)}</span> : "—"}</td>; })}
          <td>{row.passes === null ? "No data" : row.passes ? <span className="is-up">Pass</span> : <span className="is-down">Fail</span>}</td>
        </tr>)}</tbody>
      </table></div>
    </>}
  </section>;
}
