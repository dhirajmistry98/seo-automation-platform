"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CompetitorList } from "@/components/workspace/competitor-list";
import { ExportButton } from "@/components/workspace/research-extended-results";
import { comparableKeywordSnapshot, compareCompetitorKeywords, compareCompetitorMatrix, type CompetitorPositionRow, type CompetitorPositionStatus } from "@/lib/seo/competitor-positions";
import type { ImportRow } from "@/lib/seo/research-import";

type Snapshot = { id: string; kind: string; targetDomain: string; provider: string; countryCode: string; device: string; observedDate: string; result: ImportRow[] };
type Competitor = { domain: string; name: string; reason: string; visibility: number | null; source: string; report: Omit<Snapshot, "result"> | null; sharedKeywords: string[]; topPosition: number | null; evidence: Array<{ keyword: string; position: number | null; url: string }> };
type MapPoint = { domain: string; provider: string; date: string; traffic: number; keywords: number };
type Summary = { domains: Competitor[]; map: MapPoint[]; discovery: { provider: string; fetchedAt: string } | null };
type Detail = { report: Snapshot | null; baseline: Snapshot | null };
const statusLabel: Record<CompetitorPositionStatus, string> = {
  unranked: "Your export says unranked", not_in_export: "Not in your export", competitor_ahead: "Competitor ahead", you_ahead: "You ahead", tied: "Same position",
};
const colors = ["#e96306", "#5350b5", "#129c78", "#9868c6", "#be5268", "#4f82b8"];
const number = (value: number | null) => value === null ? "—" : value.toLocaleString("en-IN");
const safeHref = (value: string) => { try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) ? url.href : undefined; } catch { return undefined; } };

function PositioningMap({ points, own }: { points: MapPoint[]; own: string }) {
  const maxX = Math.max(1, ...points.map((point) => point.keywords));
  const maxY = Math.max(1, ...points.map((point) => point.traffic));
  const sorted = [...points].sort((a, b) => a.domain === own ? -1 : b.domain === own ? 1 : a.domain.localeCompare(b.domain));
  return <div className="cp-map-layout">
    <div className="cp-map-scroll"><svg viewBox="0 0 650 340" role="img" aria-label="Competitive positioning map. Exact values appear in the table below.">
      {[0, 1, 2, 3, 4].map((tick) => <g key={tick}><line x1={60 + tick * 140} y1="28" x2={60 + tick * 140} y2="286" className="cp-map-grid" /><line x1="60" y1={286 - tick * 64} x2="620" y2={286 - tick * 64} className="cp-map-grid" /></g>)}
      <text x="340" y="329" textAnchor="middle" className="cp-map-axis">Organic keywords →</text>
      <text x="16" y="170" transform="rotate(-90 16 170)" textAnchor="middle" className="cp-map-axis">Organic traffic →</text>
      {sorted.map((point, index) => {
        const x = 60 + point.keywords / maxX * 540, y = 286 - point.traffic / maxY * 244;
        return <g key={point.domain}><circle cx={x} cy={y} r={point.domain === own ? 17 : 13} fill={colors[index % colors.length]} opacity=".85"><title>{point.domain}: {number(point.keywords)} organic keywords, {number(point.traffic)} organic traffic; {point.provider}, {point.date}</title></circle><circle cx={x} cy={y} r="3" fill="white" /></g>;
      })}
    </svg></div>
    <div className="gin-scroll"><table className="gin-table cp-map-table"><thead><tr><th>Domain</th><th>Organic keywords</th><th>Organic traffic</th><th>Source / date</th></tr></thead><tbody>{sorted.map((point, index) => <tr key={point.domain}><td><span className="cp-dot" style={{ background: colors[index % colors.length] }} />{point.domain}{point.domain === own ? " · you" : ""}</td><td>{number(point.keywords)}</td><td>{number(point.traffic)}</td><td>{point.provider} · {point.date}</td></tr>)}</tbody></table></div>
  </div>;
}

function CompetitorMatrix({ competitors, endpoint, domain }: { competitors: Competitor[]; endpoint: string; domain: string }) {
  const available = competitors.filter((item) => item.report);
  const [selected, setSelected] = useState<string[]>(() => available.slice(0, 4).map((item) => item.domain));
  const [details, setDetails] = useState<Array<{ domain: string; detail: Detail }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("all");
  const [top, setTop] = useState("all");
  const [page, setPage] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all(selected.map(async (name) => {
      const response = await fetch(`${endpoint}?competitor=${encodeURIComponent(name)}`, { cache: "no-store", signal: controller.signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Could not load ${name}.`);
      return { domain: name, detail: result as Detail };
    })).then(setDetails).catch((caught) => { if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "Comparison could not be loaded."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [endpoint, selected]);
  function toggle(name: string) {
    setSelected((old) => old.includes(name) ? old.length > 1 ? old.filter((item) => item !== name) : old : old.length < 4 ? [...old, name] : old);
    setLoading(true); setDetails([]); setError(""); setPage(0);
  }
  const reference = details.find((item) => item.detail.report)?.detail.report;
  const matching = reference ? details.filter((item) => item.detail.report && comparableKeywordSnapshot(reference, item.detail.report)) : [];
  const baseline = matching.find((item) => item.detail.baseline)?.detail.baseline || null;
  const matrix = compareCompetitorMatrix(baseline?.result || [], matching.flatMap((item) => item.detail.report ? [{ domain: item.domain, rows: item.detail.report.result }] : []));
  const filtered = matrix.filter((row) => (!query || row.keyword.toLowerCase().includes(query.toLowerCase()))
    && (group === "all" || row.status === group)
    && (top === "all" || Object.values(row.positions).some((position) => position !== null && position <= Number(top))));
  const currentPage = Math.min(page, Math.max(0, Math.ceil(filtered.length / 50) - 1));
  const groups = [{ key: "all", label: "All" }, { key: "potential_gap", label: "Potential gaps" }, { key: "weak", label: "Weak" }, { key: "strong", label: "Strong" }, { key: "tied", label: "Tied" }];
  return <section className="cp-matrix-section" aria-label="Compare competitor keyword positions">
    <div><h3>Keyword gap across competitors</h3><p className="gin-empty">Choose up to four competitors. Each column shows the observed position from a matching provider export.</p></div>
    <div className="cp-domain-options">{available.map((item) => <label key={item.domain}><input type="checkbox" checked={selected.includes(item.domain)} disabled={!selected.includes(item.domain) && selected.length >= 4} onChange={() => toggle(item.domain)} />{item.domain}</label>)}</div>
    {error && <p className="gin-error" role="alert">{error}</p>}
    {loading ? <p className="gin-empty" role="status">Loading comparison…</p> : <>
      {reference && <p className="gin-empty">Comparing {reference.provider} · {reference.countryCode} · {reference.device} · {reference.observedDate}. {selected.length - matching.length > 0 ? `${selected.length - matching.length} selected export(s) use a different source, market, device, date, or report type and are excluded. ` : ""}{baseline ? "A potential gap includes keywords absent from your export, which does not establish that your site is unranked." : "Import a matching export for your site to calculate gap status."}</p>}
      {matrix.length > 0 ? <>
        <div className="gin-filters cp-filters"><label className="is-long">Keyword<input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); }} placeholder="Filter by keyword" /></label><label>Competitor position<select value={top} onChange={(event) => { setTop(event.target.value); setPage(0); }}><option value="all">All positions</option>{[3, 10, 20, 50, 100].map((value) => <option value={value} key={value}>Top {value}</option>)}</select></label></div>
        {baseline && <div className="gin-tabs is-wrap cp-statuses" role="group" aria-label="Keyword gap category">{groups.map((item) => <button type="button" key={item.key} aria-pressed={group === item.key} onClick={() => { setGroup(item.key); setPage(0); }}>{item.label} {item.key === "all" ? matrix.length : matrix.filter((row) => row.status === item.key).length}</button>)}</div>}
        <div className="cp-table-head"><strong>{number(filtered.length)} keyword{filtered.length === 1 ? "" : "s"}</strong><ExportButton rows={filtered.map((row) => ({ keyword: row.keyword, yourPosition: row.yourPosition, ...row.positions, volume: row.volume, difficulty: row.difficulty, intent: row.intent, status: row.status }))} name={`${domain}-competitor-keyword-gap`} /></div>
        <div className="gin-scroll" role="region" aria-label="Keyword gap table" tabIndex={0}><table className="gin-table cp-table"><thead><tr><th>Keyword</th>{baseline && <th>Your position</th>}{matching.map((item) => <th key={item.domain}>{item.domain}</th>)}{baseline && <th>Gap</th>}<th>Volume</th><th>KD %</th><th>Intent</th></tr></thead><tbody>{filtered.slice(currentPage * 50, (currentPage + 1) * 50).map((row) => <tr key={row.keyword}><td>{row.keyword}</td>{baseline && <td>{row.yourPosition === null ? "—" : `#${row.yourPosition}`}</td>}{matching.map((item) => <td key={item.domain}>{row.positions[item.domain] === null ? "—" : `#${row.positions[item.domain]}`}</td>)}{baseline && <td>{row.status === "potential_gap" ? "Potential gap" : row.status === "weak" ? "Competitor ahead" : row.status === "strong" ? "You ahead" : "Tied"}</td>}<td>{number(row.volume)}</td><td>{number(row.difficulty)}</td><td>{row.intent || "—"}</td></tr>)}{!filtered.length && <tr><td colSpan={matching.length + (baseline ? 6 : 4)}>No keywords match these filters.</td></tr>}</tbody></table></div>
        {filtered.length > 50 && <div className="cp-pages"><button type="button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button><span>Page {currentPage + 1} of {Math.ceil(filtered.length / 50)}</span><button type="button" disabled={(currentPage + 1) * 50 >= filtered.length} onClick={() => setPage(currentPage + 1)}>Next</button></div>}
      </> : <p className="gin-empty">No matching ranked keywords in the selected exports.</p>}
    </>}
  </section>;
}

export function CompetitorPositionsPanel({ domain }: { domain: string }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [selected, setSelected] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [top, setTop] = useState("all");
  const [minVolume, setMinVolume] = useState("all");
  const [maxDifficulty, setMaxDifficulty] = useState("all");
  const [status, setStatus] = useState("all");
  const [intent, setIntent] = useState("all");
  const [feature, setFeature] = useState("all");
  const [page, setPage] = useState(0);
  const [finding, setFinding] = useState(false);
  const [version, setVersion] = useState(0);
  const endpoint = `/api/sites/${encodeURIComponent(domain)}/position-competitors`;
  const importHref = `/dashboard/research/${encodeURIComponent(domain)}#research-imports`;

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { cache: "no-store", signal: controller.signal }).then(async (response) => { const payload = await response.json(); if (!response.ok) throw new Error(payload.error || "Competitors could not be loaded."); return payload as Summary; })
      .then((payload) => { setSummary(payload); setLoadingDetail(Boolean(payload.domains.length)); setSelected(payload.domains.find((item) => item.report)?.domain || payload.domains[0]?.domain || ""); })
      .catch((caught) => { if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "Competitors could not be loaded."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [endpoint, version]);
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    fetch(`${endpoint}?competitor=${encodeURIComponent(selected)}`, { cache: "no-store", signal: controller.signal }).then(async (response) => { const payload = await response.json(); if (!response.ok) throw new Error(payload.error || "Ranking data could not be loaded."); return payload as Detail; })
      .then(setDetail).catch((caught) => { if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "Ranking data could not be loaded."); })
      .finally(() => { if (!controller.signal.aborted) setLoadingDetail(false); });
    return () => controller.abort();
  }, [endpoint, selected]);

  const competitor = summary?.domains.find((item) => item.domain === selected);
  const report = detail?.report;
  const baseline = detail?.baseline;
  const rows: CompetitorPositionRow[] = report ? baseline ? compareCompetitorKeywords(baseline.result, report.result)
    : compareCompetitorKeywords([], report.result) : [];
  const intents = [...new Set(rows.map((row) => row.intent).filter(Boolean))].sort();
  const groups = [
    { key: "all", label: "All", count: rows.length },
    { key: "gaps", label: "Potential gaps", count: rows.filter((row) => row.status === "unranked" || row.status === "not_in_export").length },
    { key: "weak", label: "Weak", count: rows.filter((row) => row.status === "competitor_ahead").length },
    { key: "strong", label: "Strong", count: rows.filter((row) => row.status === "you_ahead").length },
    { key: "shared", label: "Shared", count: rows.filter((row) => ["competitor_ahead", "you_ahead", "tied"].includes(row.status)).length },
  ];
  const filtered = rows.filter((row) => (!query || row.keyword.toLowerCase().includes(query.toLowerCase()))
    && (top === "all" || row.competitorPosition <= Number(top))
    && (minVolume === "all" || row.volume !== null && row.volume >= Number(minVolume))
    && (maxDifficulty === "all" || row.difficulty !== null && row.difficulty <= Number(maxDifficulty))
    && (status === "all" || status === "gaps" && ["unranked", "not_in_export"].includes(row.status)
      || status === "weak" && row.status === "competitor_ahead" || status === "strong" && row.status === "you_ahead"
      || status === "shared" && ["competitor_ahead", "you_ahead", "tied"].includes(row.status))
    && (intent === "all" || row.intent === intent)
    && (feature === "all" || row.serpFeatures.toLowerCase().includes("ai overview")));
  const currentPage = Math.min(page, Math.max(0, Math.ceil(filtered.length / 50) - 1));
  const mapPoints = summary?.map || [];
  function chooseCompetitor(value: string) {
    setSelected(value); setLoadingDetail(true); setDetail(null); setError(""); setPage(0); setQuery(""); setTop("all"); setMinVolume("all"); setMaxDifficulty("all"); setStatus("all"); setIntent("all"); setFeature("all");
  }

  async function findCompetitors() {
    setFinding(true); setError("");
    try {
      const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/research`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "competitors" }) });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload) throw new Error(payload?.error || "The search took too long or failed. Please try again.");
      setVersion((old) => old + 1);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Competitors could not be found."); }
    finally { setFinding(false); }
  }

  return <div className="cp-panel">
    <div className="cp-intro"><div><h3>Competitors in position tracking</h3><p>Compare observed rankings for your saved and discovered competitors. Search Console supplies positions for your own site; competitor keyword positions require a dated provider export.</p></div><div className="cp-links"><button type="button" onClick={findCompetitors} disabled={finding}>{finding ? "Searching Google…" : "Find competitors"}</button><Link href={`/dashboard/websites/${encodeURIComponent(domain)}`}>Manage competitors</Link><Link href={importHref}>Import ranking data</Link></div></div>
    {error && <p className="gin-error" role="alert">{error}</p>}
    {loading ? <p className="gin-empty" role="status">Loading competitors…</p> : !summary?.domains.length ? <div className="cp-empty"><strong>No competitors saved yet</strong><p>Add competitor domains in website settings or discover them in Research. Import their ranking exports to compare keywords here.</p><Link href={`/dashboard/research/${encodeURIComponent(domain)}`}>Discover competitors</Link></div> : <>
      <CompetitorList items={summary.domains} selected={selected} onSelect={chooseCompetitor} />
      <div className="cp-selection"><label>Competitor<select value={selected} onChange={(event) => chooseCompetitor(event.target.value)}>{summary.domains.map((item) => <option key={item.domain} value={item.domain}>{item.domain}{item.report ? " · ranking data" : " · no ranking export"}</option>)}</select></label><span>{summary.domains.length} competitor{summary.domains.length === 1 ? "" : "s"} available</span></div>
      {competitor && <p className="gin-empty">{competitor.source === "discovered" ? "Found in saved Google search evidence" : competitor.source === "saved" ? "Saved in website settings" : "Found in your uploaded research"}{summary.discovery && competitor.source === "discovered" ? ` · ${summary.discovery.provider}` : ""}.</p>}
      {loadingDetail ? <p className="gin-empty" role="status">Loading ranking observations…</p> : report ? <>
        <div className="cp-source"><strong>{report.targetDomain}</strong><span>{report.provider} · {report.countryCode} · {report.device} · observed {report.observedDate} · {number(rows.length)} ranked keywords in this export</span></div>
        {baseline ? <p className="gin-empty">Compared with your {baseline.provider} export from {baseline.observedDate} in the same market and device. Potential gaps combine explicitly unranked terms and terms absent from your export; absence alone does not prove that you do not rank. Weak means this competitor ranks higher on a shared keyword.</p> : <p className="gin-empty">Import your own {report.kind === "import_positions" ? "independent rankings" : "keyword data"} from {report.provider} for {report.countryCode}, {report.device}, dated {report.observedDate} to unlock missing and weak keyword comparisons. Other sources or dates are not mixed.</p>}
        <div className="gin-filters cp-filters"><label className="is-long">Keyword<input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); }} placeholder="Filter by keyword" /></label><label>Position<select value={top} onChange={(event) => { setTop(event.target.value); setPage(0); }}><option value="all">All positions</option>{[3, 10, 20, 50, 100].map((value) => <option key={value} value={value}>Top {value}</option>)}</select></label>{rows.some((row) => row.volume !== null) && <label>Volume<select value={minVolume} onChange={(event) => { setMinVolume(event.target.value); setPage(0); }}><option value="all">Any volume</option>{[100, 1000, 10000].map((value) => <option key={value} value={value}>{number(value)}+</option>)}</select></label>}{rows.some((row) => row.difficulty !== null) && <label>KD %<select value={maxDifficulty} onChange={(event) => { setMaxDifficulty(event.target.value); setPage(0); }}><option value="all">Any difficulty</option>{[20, 40, 60, 80].map((value) => <option key={value} value={value}>Up to {value}</option>)}</select></label>}{intents.length > 0 && <label>Intent<select value={intent} onChange={(event) => { setIntent(event.target.value); setPage(0); }}><option value="all">All intents</option>{intents.map((value) => <option key={value}>{value}</option>)}</select></label>}{rows.some((row) => row.serpFeatures) && <label>SERP features<select value={feature} onChange={(event) => { setFeature(event.target.value); setPage(0); }}><option value="all">All features</option><option value="ai_overview">AI Overview in export</option></select></label>}</div>
        {baseline && <div className="gin-tabs is-wrap cp-statuses" role="group" aria-label="Keyword comparison">{groups.map((group) => <button type="button" key={group.key} aria-pressed={status === group.key} onClick={() => { setStatus(group.key); setPage(0); }}>{group.label} {group.count}</button>)}</div>}
        <div className="cp-table-head"><strong>{number(filtered.length)} keyword{filtered.length === 1 ? "" : "s"}</strong><ExportButton rows={filtered} name={`${domain}-${selected}-keyword-comparison`} /></div>
        <div className="gin-scroll" role="region" aria-label="Competitor keyword positions" tabIndex={0}><table className="gin-table cp-table"><thead><tr><th>Keyword</th>{baseline && <th>Your position</th>}<th>{selected} position</th>{baseline && <th>Comparison</th>}<th>Volume</th><th>KD %</th><th>Intent</th><th>SERP features</th><th>Ranking page</th></tr></thead><tbody>{filtered.slice(currentPage * 50, (currentPage + 1) * 50).map((row) => <tr key={row.keyword}><td>{row.keyword}</td>{baseline && <td>{row.yourPosition === null ? "—" : `#${row.yourPosition}`}</td>}<td>#{row.competitorPosition}</td>{baseline && <td>{statusLabel[row.status]}</td>}<td>{number(row.volume)}</td><td>{number(row.difficulty)}</td><td>{row.intent || "—"}</td><td>{row.serpFeatures || "—"}</td><td>{safeHref(row.url) ? <a href={safeHref(row.url)} target="_blank" rel="noopener noreferrer">Open page</a> : "—"}</td></tr>)}{!filtered.length && <tr><td colSpan={baseline ? 9 : 7}>No keywords match these filters.</td></tr>}</tbody></table></div>
        {filtered.length > 50 && <div className="cp-pages"><button type="button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button><span>Page {currentPage + 1} of {Math.ceil(filtered.length / 50)}</span><button type="button" disabled={(currentPage + 1) * 50 >= filtered.length} onClick={() => setPage(currentPage + 1)}>Next</button></div>}
      </> : competitor && <div className="cp-empty"><strong>No ranking export for {selected}</strong><p>Its saved search evidence can show a few observed results, but it is not a complete keyword index.</p>{competitor.evidence.length ? <div className="gin-scroll"><table className="gin-table"><thead><tr><th>Search topic</th><th>Observed position</th><th>Evidence</th></tr></thead><tbody>{competitor.evidence.map((item, index) => <tr key={`${item.url}-${index}`}><td>{item.keyword || competitor.sharedKeywords.join(", ") || "Saved search"}</td><td>{item.position ? `#${item.position}` : "—"}</td><td><a href={item.url} target="_blank" rel="noopener noreferrer">Open result</a></td></tr>)}</tbody></table></div> : null}<Link href={importHref}>Import this competitor&apos;s ranking export</Link></div>}
      {summary.domains.some((item) => item.report) && <CompetitorMatrix competitors={summary.domains} endpoint={endpoint} domain={domain} />}
      <div className="cp-map-section"><h3>Competitive positioning map</h3><p className="gin-empty">Organic keywords and traffic come only from dated domain overview exports. Values from different sources or dates may not be directly comparable.</p>{mapPoints.length ? <PositioningMap points={mapPoints} own={domain} /> : <p className="gin-empty">No domain overview data yet. <Link href={importHref}>Import overview exports</Link> for your site and competitors to draw the map.</p>}</div>
    </>}
  </div>;
}
