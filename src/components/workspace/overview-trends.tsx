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

/** Date ranges end today by default and move forward as the day changes. */
export function OverviewTrends({ domain, imports, scores, today, gaProperty, canConnect }: { domain: string; imports: TrendSnapshot[]; scores: ExplorerTab; today: string; gaProperty?: string; canConnect: boolean }) {
  const router = useRouter();
  const [currentDay, setCurrentDay] = useState(today);
  const [country, setCountry] = useState("");
  const [source, setSource] = useState<Source>("search");
  const [chosen, setChosen] = useState("");
  const latest = currentDay;
  const [picked, setPicked] = useState<{ start: string; end: string } | null>(null);
  const [days, setDays] = useState<number>(28);
  const endDate = picked ? (picked.end > latest ? latest : picked.end) : latest;
  const startDate = picked ? (picked.start > endDate ? endDate : picked.start) : addReportDays(endDate, -(days - 1));

  // The server only knows the UTC date, so switch to the visitor's own date and keep it current.
  useEffect(() => {
    let shown = today;
    const update = () => {
      const now = new Date().toLocaleDateString("en-CA");
      if (now === shown) return;
      shown = now;
      setCurrentDay(now);
      router.refresh();
    };
    const first = window.setTimeout(update, 0);
    const timer = window.setInterval(update, 60_000);
    return () => { window.clearTimeout(first); window.clearInterval(timer); };
  }, [router, today]);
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
      {endDate > addReportDays(currentDay, source === "search" ? -3 : -1) && <p className="date-range-note">{source === "search" ? "Search Console figures for the last 3 days are incomplete and can still change. Today may not appear yet." : "Today\u2019s Analytics figures are incomplete and can still change."}</p>}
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
