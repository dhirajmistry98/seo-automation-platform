"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { TrendExplorer, type ExplorerTab } from "./trend-explorer";
import { importedTrendTab } from "@/lib/seo/import-trends";
import type { TrendSnapshot } from "@/lib/seo/overview-trends";

const COUNTRIES = [["IN", "IND", "🇮🇳 India"], ["WORLD", "", "Worldwide"], ["US", "USA", "🇺🇸 US"], ["GB", "GBR", "🇬🇧 UK"], ["CA", "CAN", "🇨🇦 CA"], ["AU", "AUS", "Australia"], ["DE", "DEU", "Germany"], ["FR", "FRA", "France"], ["AE", "ARE", "UAE"], ["SG", "SGP", "Singapore"]] as const;
const PRIMARY_COUNTRIES = COUNTRIES.slice(0, 5);
export function OverviewTrends({ domain, imports, google, scores }: { domain: string; imports: TrendSnapshot[]; google: TrendSnapshot[]; scores: ExplorerTab }) {
  const [country, setCountry] = useState("IN"); const [source, setSource] = useState("google"); const [chosen, setChosen] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const router = useRouter();
  const country3 = COUNTRIES.find(([code]) => code === country)?.[1] || "";
  const extra = [...new Set(imports.map((r) => r.country))].filter((c) => !COUNTRIES.some(([code]) => code === c));
  const options = imports.filter((r) => r.country === country);
  const imported = options.find((r) => r.id === chosen) || options[0];
  const g = country === "WORLD" || country3 ? google.find((r) => r.country === (country3 || "WORLD")) : undefined;
  const tabs: ExplorerTab[] = source === "scores" ? [scores] : source === "imported" ? [importedTrendTab(imported?.rows || [], imported?.provider || "Imported data")] : [{
    key: "google", label: "Google data", emptyText: "Google is connected. Daily Search Console history has not been loaded for this market yet.",
    series: [
      { key: "clicks", label: "Clicks", color: "var(--data-traffic)", axis: "left", defaultOn: true },
      { key: "impressions", label: "Impressions", color: "var(--data-keywords)", axis: "right", defaultOn: true },
      { key: "ctr", label: "CTR (%)", color: "var(--data-domains)", axis: "left", defaultOn: false },
      { key: "position", label: "Average position", color: "var(--data-mentions)", axis: "right", defaultOn: false },
    ].map((s) => ({ ...s, axis: s.axis as "left" | "right", points: (g?.rows || []).filter((r) => typeof r[s.key] === "number").map((r) => ({ t: Date.parse(String(r.date)), label: String(r.date), value: r[s.key] as number })) })),
  }];
  async function refresh() {
    if (busy) return; setBusy(true); setError("");
    try {
      const base = `/api/sites/${encodeURIComponent(domain)}/search-console`;
      const listResponse = await fetch(base); const list = await listResponse.json(); if (!listResponse.ok) throw new Error(list.error || "Could not read Search Console properties.");
      const property = list.properties?.[0]?.siteUrl; if (!property) throw new Error("Connect a Search Console property for this website first.");
      const endDate = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10), startDate = new Date(Date.now() - 92 * 86400000).toISOString().slice(0, 10);
      const response = await fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ property, dimension: "date", country: country3.toLowerCase(), startDate, endDate, compare: false }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "Daily history could not be loaded.");
      if (!data.report?.rowCount) setError("Google returned no daily observations for this market and period.");
      router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load history."); } finally { setBusy(false); }
  }
  return <section className="performance-history" aria-label="Performance history">
    <div className="overview-trend-toolbar"><div className="overview-country" role="group" aria-label="History market">{PRIMARY_COUNTRIES.map(([code, , name]) => <button key={code} type="button" aria-pressed={country === code} disabled={busy || source === "scores"} onClick={() => { setCountry(code); setChosen(""); setError(""); }}>{name}</button>)}<label><span className="sr-only">More countries</span><select aria-label="More countries" value={PRIMARY_COUNTRIES.some(([code]) => code === country) ? "" : country} disabled={busy || source === "scores"} onChange={(e) => { setCountry(e.target.value); setChosen(""); setError(""); }}><option value="" disabled>More…</option>{COUNTRIES.slice(PRIMARY_COUNTRIES.length).map(([c, , n]) => <option key={c} value={c}>{n}</option>)}{extra.map((c) => <option key={c}>{c}</option>)}</select></label></div><small>{source === "scores" ? "Site-wide scores" : source === "google" ? g?.observedDate || "India is selected by default · load daily history to begin" : imported ? `Export observed ${imported.observedDate}` : "No export for this market"}</small></div>
    <div className="trend-tabs" role="group" aria-label="Data source">{[["imported", "Imported data"], ["google", "Google data"], ["scores", "Scores"]].map(([v, text]) => <button type="button" key={v} aria-pressed={source === v} className={source === v ? "is-current" : ""} disabled={busy} onClick={() => { setSource(v); setError(""); }}>{text}</button>)}</div>
    {source === "imported" && <div className="import-actions">{options.length > 0 && <label>Source and snapshot<select value={imported?.id} onChange={(e) => setChosen(e.target.value)}>{options.map((r) => <option value={r.id} key={r.id}>{r.provider} · {r.device} · {r.observedDate}</option>)}</select></label>}<Link href={`/dashboard/research/${encodeURIComponent(domain)}#research-imports`}>Import domain history</Link></div>}
    <TrendExplorer key={`${source}-${country}-${chosen}`} tabs={tabs} hideTabs />
    {source === "google" && <div className="import-actions"><button type="button" onClick={() => void refresh()} disabled={busy || (country !== "WORLD" && !country3)}>{busy ? "Loading daily history…" : "Load last 90 days from Google"}</button><small>Daily clicks and impressions · all devices · India is selected by default · data delayed about 3 days</small></div>}
    {source === "imported" && <p className="research-data-note">Metrics and dates come from the selected export. Worldwide requires a Worldwide export and is never calculated by adding country samples. Blank metrics remain unavailable.</p>}
    {error && <p className="research-error" role="alert">{error}</p>}
  </section>;
}
