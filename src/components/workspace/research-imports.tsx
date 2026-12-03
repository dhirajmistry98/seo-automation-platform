"use client";

import { useEffect, useRef, useState } from "react";
import { IMPORT_HEADERS, IMPORT_KINDS, IMPORT_LABELS, comparable, comparePositions, keywordGap, parseResearchImport, type ImportedReport, type ImportKind, type ImportRow } from "@/lib/seo/research-import";
import { ExportButton } from "@/components/workspace/research-extended-results";
import { ColumnChart, DonutChart } from "@/components/workspace/charts";
import { TrendExplorer } from "@/components/workspace/trend-explorer";
import { importedTrendTab } from "@/lib/seo/import-trends";

type Summary = Omit<ImportedReport, "result"> & { rowCount: number };
async function payload(response: Response) { const data = await response.json(); if (!response.ok) throw new Error(data.error || "The request failed."); return data; }
const label = (r: Summary) => `${IMPORT_LABELS[r.kind]} · ${r.targetDomain} · ${r.countryCode} · ${r.observedDate}`;

export function ResearchImports({ domain }: { domain: string }) {
  const [kind, setKind] = useState<ImportKind>("import_keywords");
  const [targetDomain, setTargetDomain] = useState(domain);
  const [provider, setProvider] = useState("Semrush");
  const [countryCode, setCountry] = useState("IN");
  const [device, setDevice] = useState("desktop");
  const [observedDate, setDate] = useState("");
  const [csv, setCsv] = useState("");
  const [preview, setPreview] = useState<ImportRow[] | null>(null);
  const [history, setHistory] = useState<Summary[]>([]);
  const [active, setActive] = useState<ImportedReport | null>(null);
  const [reference, setReference] = useState<ImportedReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deleteId, setDeleteId] = useState("");
  const serial = useRef(0);
  const endpoint = `/api/sites/${encodeURIComponent(domain)}/research-imports`;
  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal }).then(payload).then((p) => setHistory(p.history)).catch((e) => { if (!controller.signal.aborted) setError(e.message); });
    const invalidate = () => { serial.current++; };
    return () => { controller.abort(); invalidate(); };
  }, [endpoint]);
  async function select(id: string, baseline = false) {
    const requestId = ++serial.current; setError(""); setBusy(true);
    try { const p = await payload(await fetch(`${endpoint}?id=${encodeURIComponent(id)}`)); if (requestId !== serial.current) return;
      if (baseline) setReference(p.report); else { setActive(p.report); setReference(null); setDeleteId(""); }
    } catch (e) { if (requestId === serial.current) setError(e instanceof Error ? e.message : "Could not load the import."); }
    finally { if (requestId === serial.current) setBusy(false); }
  }
  async function save(event: React.FormEvent) {
    event.preventDefault(); if (busy) return; setError(""); setNotice("");
    try {
      if (!preview) { setPreview(parseResearchImport(kind, csv, targetDomain.trim().toLowerCase().replace(/^www\./, ""))); return; }
      setBusy(true);
      const p = await payload(await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, targetDomain, provider, countryCode, device, observedDate, csv }) }));
      setActive(p.report); setReference(null); setPreview(null); setCsv("");
      setHistory((h) => [p.report, ...h.filter((r) => r.id !== p.report.id)].slice(0, 50));
      setNotice(p.duplicate ? "This exact export is already saved. Loaded the existing report." : "Import saved. Overview charts update when you reopen the website overview.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not import this file."); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!active || busy) return; setBusy(true); setError("");
    try { await payload(await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete", id: active.id }) })); setHistory((h) => h.filter((r) => r.id !== active.id)); setActive(null); setReference(null); setDeleteId(""); setNotice("Import deleted. Previously shared report snapshots keep their saved data until revoked."); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not delete the import."); } finally { setBusy(false); }
  }
  function template() { const link = document.createElement("a"); const url = URL.createObjectURL(new Blob([IMPORT_HEADERS[kind].join(",") + "\r\n"], { type: "text/csv" })); link.href = url; link.download = `${kind}-template.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
  const baselines = active ? history.filter((r) => r.id !== active.id && comparable(active, r, active.kind !== "import_keywords") && (active.kind === "import_keywords" ? r.targetDomain === domain && active.targetDomain !== domain && r.observedDate === active.observedDate : r.observedDate < active.observedDate)) : [];
  return <section className="import-workspace" id="research-imports" aria-label="Imported research">
    <header><p className="workspace-eyebrow">YOUR RESEARCH DATA</p><h2>Bring your exports into one workspace</h2><p>Import keyword, ranking, backlink, Maps and domain-history CSV exports. Every result retains its source, market and observation date.</p></header>
    <div className="import-layout">
      <form className="research-form import-form" onSubmit={save}>
        <fieldset disabled={busy}>
          <legend>Upload a report</legend>
          <label>Report type<select value={kind} onChange={(e) => { setKind(e.target.value as ImportKind); setPreview(null); }}>{IMPORT_KINDS.map((k) => <option key={k} value={k}>{IMPORT_LABELS[k]}</option>)}</select></label>
          <label>Target domain<input value={targetDomain} maxLength={253} onChange={(e) => { setTargetDomain(e.target.value); setPreview(null); }} required placeholder="example.com" /></label>
          <label>Data source<input value={provider} maxLength={80} onChange={(e) => setProvider(e.target.value)} required placeholder="Semrush, Ahrefs or your rank tracker" /></label>
          <div className="import-form-grid"><label>Market<select value={["WORLD", "IN", "US", "GB", "CA", "AU", "DE", "FR", "AE", "SG"].includes(countryCode) ? countryCode : "OTHER"} onChange={(e) => setCountry(e.target.value)}><option value="WORLD">Worldwide</option>{["IN", "US", "GB", "CA", "AU", "DE", "FR", "AE", "SG"].map((c) => <option key={c}>{c}</option>)}<option value="OTHER">Another country</option></select></label><label>Country code<input aria-label="Export country code" value={countryCode === "OTHER" ? "" : countryCode} onChange={(e) => setCountry(e.target.value.toUpperCase())} maxLength={5} required pattern="[A-Z]{2}|WORLD" /></label></div>
          <div className="import-form-grid"><label>Device<select value={device} onChange={(e) => setDevice(e.target.value)}><option value="desktop">Desktop</option><option value="mobile">Mobile</option><option value="all">All devices</option></select></label><label>Observed on<input type="date" value={observedDate} required onChange={(e) => setDate(e.target.value)} /></label></div>
          <label>CSV file<input type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values" onChange={async (e) => { const f = e.target.files?.[0]; setPreview(null); setError(""); if (!f) return; if (f.size > 1_000_000) { setError("Use a file smaller than 1 MB."); return; } try { setCsv(await f.text()); } catch { setError("Could not read that file."); } e.target.value = ""; }} /></label>
          <label>Or paste CSV<textarea value={csv} onChange={(e) => { setCsv(e.target.value); setPreview(null); }} rows={5} required placeholder={IMPORT_HEADERS[kind].join(",")} /></label>
          {kind === "import_backlinks" && <p className="research-data-note">For referring-domain geography in Site Audit, include an optional <code>Source country</code> column with the country name or code from your backlink provider.</p>}
          <p className="research-data-note">Up to 1,000 rows. Blank metrics stay unknown. Independent rankings must be whole numbers. Use blank or “not ranked” for a checked keyword with no position.</p>
          <div className="import-actions"><button type="button" onClick={template}>Download template</button><button type="submit" disabled={!csv.trim()}>{busy ? "Saving…" : preview ? `Save ${preview.length} rows` : "Validate and preview"}</button></div>
        </fieldset>
      </form>
      <div className="import-results" aria-busy={busy}>
        {error && <p role="alert" className="research-error">{error}</p>}{notice && <p role="status" className="research-success">{notice}</p>}
        {preview && <><h3>Preview · {preview.length} validated rows</h3><p>Review the source, date and market before saving.</p><ImportTable rows={preview.slice(0, 5)} /></>}
        <label className="import-history-label">Saved exports<select disabled={busy} value={active?.id || ""} onChange={(e) => { if (e.target.value) void select(e.target.value); }}><option value="">Select an export</option>{history.map((r) => <option key={r.id} value={r.id}>{label(r)}</option>)}</select></label>
        {active ? <>
          <div className="import-result-head"><div><h3>{IMPORT_LABELS[active.kind]}</h3><p>{active.targetDomain} · {active.provider} export · {active.countryCode} · {active.device} · observed {active.observedDate}</p></div><ExportButton rows={active.result} name={`${active.targetDomain}-${active.kind}-${active.observedDate}`} /></div>
          {baselines.length > 0 && <label className="import-history-label">{active.kind === "import_keywords" ? "Compare with your keyword export" : "Compare with an earlier export"}<select disabled={busy} value={reference?.id || ""} onChange={(e) => { if (e.target.value) void select(e.target.value, true); else setReference(null); }}><option value="">No comparison</option>{baselines.map((r) => <option key={r.id} value={r.id}>{label(r)}</option>)}</select></label>}
          <ImportResults report={active} reference={reference} />
          <p className="research-data-note">These are uploaded observations. A row missing from an export does not prove a ranking or backlink was lost. Comparisons use matching sources, markets and devices. Keyword gaps also require matching observation dates.</p>
          <div className="import-actions">{deleteId === active.id ? <><span>Delete this saved export?</span><button type="button" onClick={() => void remove()} disabled={busy}>Confirm deletion</button><button type="button" onClick={() => setDeleteId("")}>Cancel</button></> : <button type="button" onClick={() => setDeleteId(active.id)}>Delete export</button>}</div>
        </> : <div className="import-empty"><h3>Start with an export</h3><p>Download a template or upload a CSV with the matching headers. Save two observations to compare ranking changes, or your domain and a competitor to identify keyword gaps.</p></div>}
      </div>
    </div>
  </section>;
}

export function ImportTable({ rows }: { rows: Array<Record<string, unknown>> }) {
  const [page, setPage] = useState(0); const [filter, setFilter] = useState("");
  const matches = rows.filter((row) => !filter || Object.values(row).some((v) => String(v ?? "").toLowerCase().includes(filter.toLowerCase())));
  const current = Math.min(page, Math.max(0, Math.ceil(matches.length / 50) - 1));
  const cols = [...new Set(rows.flatMap(Object.keys))];
  return <div className="import-table"><label>Filter rows<input type="search" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(0); }} /></label><div className="research-table-wrap" tabIndex={0} role="region" aria-label="Imported data table"><table className="research-table"><thead><tr>{cols.map((c) => <th key={c}>{c.replace(/([A-Z])/g, " $1")}</th>)}</tr></thead><tbody>{matches.slice(current * 50, (current + 1) * 50).map((r, i) => <tr key={i}>{cols.map((c) => <td key={c}>{r[c] === null || r[c] === undefined || r[c] === "" ? "—" : String(r[c])}</td>)}</tr>)}{!matches.length && <tr><td colSpan={cols.length || 1}>No matching rows.</td></tr>}</tbody></table></div>{matches.length > 50 && <div className="import-actions"><button type="button" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</button><span>Page {current + 1} of {Math.ceil(matches.length / 50)}</span><button type="button" disabled={(current + 1) * 50 >= matches.length} onClick={() => setPage(current + 1)}>Next</button></div>}</div>;
}
function ImportResults({ report, reference }: { report: ImportedReport; reference: ImportedReport | null }) {
  let rows: Array<Record<string, unknown>> = report.result;
  if (reference && report.kind === "import_keywords") rows = keywordGap(reference.result, report.result);
  if (reference && report.kind === "import_positions") rows = comparePositions(report.result, reference.result);
  if (reference && report.kind === "import_backlinks") {
    const old = new Map(reference.result.map((r) => [`${r.sourceUrl}\n${r.targetUrl}`, r]));
    rows = report.result.map((r) => ({ ...r, previousStatus: old.get(`${r.sourceUrl}\n${r.targetUrl}`)?.status ?? "absent from prior upload" }));
  }
  const ranks = report.result.map((r) => typeof r.position === "number" ? r.position : null);
  return <>{["import_keywords", "import_positions"].includes(report.kind) && <ColumnChart label="Rankings in this export" data={[{ label: "1–3", value: ranks.filter((n) => n !== null && n <= 3).length }, { label: "4–10", value: ranks.filter((n) => n !== null && n > 3 && n <= 10).length }, { label: "11–20", value: ranks.filter((n) => n !== null && n > 10 && n <= 20).length }, { label: "21+", value: ranks.filter((n) => n !== null && n > 20).length }, { label: report.kind === "import_keywords" ? "Unknown" : "No rank", value: ranks.filter((n) => n === null).length }]} />}{report.kind === "import_backlinks" && <DonutChart label="Backlink states in this export" slices={[{ label: "Live", tone: "good", value: rows.filter((r) => r.status === "live").length }, { label: "New", tone: "ok", value: rows.filter((r) => r.status === "new").length }, { label: "Lost", tone: "bad", value: rows.filter((r) => r.status === "lost").length }, { label: "Unknown", tone: "none", value: rows.filter((r) => r.status === "unknown").length }]} />}{report.kind === "import_maps" && <MapsGrid rows={report.result} />}{report.kind === "import_overview" && <TrendExplorer tabs={[importedTrendTab(report.result, report.provider)]} />}{reference && <div className="import-actions"><p>Compared with {reference.targetDomain} · {reference.observedDate}</p><ExportButton rows={rows} name={`${report.targetDomain}-comparison`} /></div>}<ImportTable key={`${report.id}-${reference?.id || ""}`} rows={rows} /></>;
}
function MapsGrid({ rows }: { rows: ImportRow[] }) {
  const keywords = [...new Set(rows.map((r) => String(r.keyword)))]; const [chosen, setChosen] = useState(""); const keyword = keywords.includes(chosen) ? chosen : keywords[0];
  const points = rows.filter((r) => r.keyword === keyword);
  const lat = points.map((r) => Number(r.latitude)), lon = points.map((r) => Number(r.longitude));
  const minLat = Math.min(...lat), maxLat = Math.max(...lat), minLon = Math.min(...lon), maxLon = Math.max(...lon);
  const longitudeScale = Math.max(0.01, Math.cos((minLat + maxLat) / 2 * Math.PI / 180));
  const spanX = (maxLon - minLon) * longitudeScale, spanY = maxLat - minLat;
  const scale = Math.min(spanX ? 430 / spanX : Infinity, spanY ? 250 / spanY : Infinity);
  const projectX = (lon: number) => spanX ? 240 + (lon - (minLon + maxLon) / 2) * longitudeScale * scale : 240;
  const projectY = (lat: number) => spanY ? 150 - (lat - (minLat + maxLat) / 2) * scale : 150;
  const ranked = points.filter((r) => typeof r.position === "number");
  return <div className="import-map"><label>Grid keyword<select value={keyword} onChange={(e) => setChosen(e.target.value)}>{keywords.map((k) => <option key={k}>{k}</option>)}</select></label><p>{ranked.length} of {points.length} points ranked · {points.filter((r) => typeof r.position === "number" && r.position <= 3).length} in the top 3. North is up.</p><svg viewBox="0 0 480 300" role="img" aria-label={`Geographic ranking points for ${keyword}. Detailed coordinates and ranks are in the table below.`}>{points.map((r, i) => { const x = projectX(Number(r.longitude)); const y = projectY(Number(r.latitude)); const n = typeof r.position === "number" ? r.position : null; return <g key={i}><circle cx={x} cy={y} r={points.length > 100 ? 7 : 13} fill={n === null ? "var(--rank-unknown, #555)" : n <= 3 ? "var(--rank-good, #15783d)" : n <= 10 ? "var(--rank-mid, #946000)" : "var(--rank-poor, #bd3434)"}><title>{`${r.latitude}, ${r.longitude}: ${n ?? "unranked"}`}</title></circle>{points.length <= 100 && <text x={x} y={y + 4} textAnchor="middle" fill="white" fontSize="10">{n ?? "—"}</text>}</g>; })}</svg><p className="research-data-note">Points use the coordinates in the export. Green = 1–3, amber = 4–10, red = 11+, gray = checked but unranked.</p></div>;
}
