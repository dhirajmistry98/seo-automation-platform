"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, Globe } from "lucide-react";
import { CountryPicker } from "./country-picker";
import { GoogleTrends } from "./google-trends";
import { TrendExplorer, type ExplorerTab } from "./trend-explorer";
import { COUNTRIES, countryFlag } from "@/lib/seo/countries";
import { addReportDays } from "@/lib/integrations/google-reports";
import { importedTrendTab } from "@/lib/seo/import-trends";
import type { TrendSnapshot } from "@/lib/seo/overview-trends";

const QUICK = [["US", "US"], ["GB", "UK"], ["IN", "IN"]] as const;
const PRESETS = [1, 7, 28, 90, 365] as const;
const SOURCES = [["analytics", "Google Analytics"], ["search", "Search Console"], ["imported", "Imported data"], ["scores", "Scores"]] as const;
type Source = (typeof SOURCES)[number][0];

/** Seed the date from the server, then roll it forward at UTC midnight. */
export function OverviewTrends({ domain, imports, scores, today, gaProperty, canConnect }: { domain: string; imports: TrendSnapshot[]; scores: ExplorerTab; today: string; gaProperty?: string; canConnect: boolean }) {
  const router = useRouter();
  const [currentDay, setCurrentDay] = useState(today);
  const [country, setCountry] = useState("");
  const [source, setSource] = useState<Source>("search");
  const [chosen, setChosen] = useState("");
  // Analytics is complete up to yesterday; Search Console runs about three days behind.
  const latest = addReportDays(currentDay, source === "search" ? -3 : -1);
  const [picked, setPicked] = useState<{ start: string; end: string } | null>(null);
  const [days, setDays] = useState<number>(1);
  const endDate = picked ? (picked.end > latest ? latest : picked.end) : latest;
  const startDate = picked ? (picked.start > endDate ? endDate : picked.start) : addReportDays(endDate, -(days - 1));

  useEffect(() => {
    let timer: number;
    const refreshAtNextUtcDay = () => {
      const now = new Date();
      const nextDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
      timer = window.setTimeout(() => {
        setCurrentDay(new Date().toISOString().slice(0, 10));
        router.refresh();
        refreshAtNextUtcDay();
      }, Math.max(1_000, nextDay - now.getTime() + 50));
    };
    refreshAtNextUtcDay();
    return () => window.clearTimeout(timer);
  }, [router]);
  const choose = (start: string, end: string) => {
    if (!start || !end || start > end) return;
    const earliest = addReportDays(end, -365);
    setPicked({ start: start < earliest ? earliest : start, end });
  };
  const market = country || "WORLD";
  const options = imports.filter((r) => r.country === market);
  const imported = options.find((r) => r.id === chosen) || options[0];
  const selectMarket = (code: string) => { setCountry(code); setChosen(""); };
  const quick = !country || QUICK.some(([code]) => code === country);
  const live = source === "analytics" || source === "search";

  return <section className="performance-history" aria-label="Performance history">
    {source !== "scores" && <div className="market-bar" role="group" aria-label="Country">
      <button type="button" aria-pressed={!country} onClick={() => selectMarket("")}><Globe size={14} aria-hidden="true" /> Worldwide</button>
      {QUICK.map(([code, short]) => <button type="button" key={code} aria-pressed={country === code} onClick={() => selectMarket(code)}><span aria-hidden="true">{countryFlag(code)}</span> {short}</button>)}
      <div className={`market-more${quick ? "" : " is-selected"}`}><CountryPicker countries={COUNTRIES} value={quick ? "" : country} onChange={selectMarket} placeholder="All countries" /></div>
    </div>}
    <div className="trend-tabs" role="group" aria-label="Data source">{SOURCES.map(([value, text]) => <button type="button" key={value} aria-pressed={source === value} className={source === value ? "is-current" : ""} onClick={() => setSource(value)}>{text}</button>)}</div>
    {live && <div className="date-range">
      <div className="date-range-presets" role="group" aria-label="Quick date ranges">{PRESETS.map((value) => <button type="button" key={value} aria-pressed={!picked && days === value} onClick={() => { setDays(value); setPicked(null); }}>{value === 1 ? "24 hours" : value === 365 ? "12 months" : `${value} days`}</button>)}</div>
      <div className="date-range-fields"><CalendarDays size={15} aria-hidden="true" />
        <input type="date" aria-label="Start date" value={startDate} max={endDate} onChange={(event) => choose(event.target.value, endDate)} />
        <span aria-hidden="true">–</span>
        <input type="date" aria-label="End date" value={endDate} max={latest} onChange={(event) => choose(event.target.value < startDate ? event.target.value : startDate, event.target.value)} />
      </div>
      {!picked && days === 1 && <p className="date-range-note">This shows one complete reporting day ending {endDate}; these Google reports do not return hourly data.</p>}
    </div>}
    {live && <GoogleTrends key={`${source}-${domain}`} domain={domain} source={source} country={country} startDate={startDate} endDate={endDate} defaultProperty={source === "analytics" ? gaProperty : undefined} canConnect={canConnect} />}
    {source === "imported" && <>
      <div className="import-actions">{options.length > 0 && <label>Source and snapshot<select value={imported?.id} onChange={(e) => setChosen(e.target.value)}>{options.map((r) => <option value={r.id} key={r.id}>{r.provider} · {r.device} · {r.observedDate}</option>)}</select></label>}<Link href={`/dashboard/research/${encodeURIComponent(domain)}#research-imports`}>Import domain history</Link></div>
      <TrendExplorer key={`imported-${market}-${chosen}`} tabs={[importedTrendTab(imported?.rows || [], imported?.provider || "Imported data")]} hideTabs />
      <p className="research-data-note">Metrics and dates come from the selected export. Worldwide requires a Worldwide export and is never calculated by adding country samples. Blank metrics remain unavailable.</p>
    </>}
    {source === "scores" && <TrendExplorer tabs={[scores]} hideTabs />}
  </section>;
}
