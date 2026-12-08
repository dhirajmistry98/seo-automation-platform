import Link from "next/link";
import { MiniArea, RingScore } from "@/components/workspace/charts";
import { COUNTRIES } from "@/lib/seo/countries";
import type { positionSummary } from "@/lib/seo/position-summary";

type Data = ReturnType<typeof positionSummary>;
const day = (value: string | Date) => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

/** Places gained (green) or lost (red) since the previous period. */
function Moved({ now, before }: { now: number | null; before: number | null }) {
  if (now === null || before === null) return null;
  const places = Math.round((before - now) * 10) / 10;
  if (!places) return null;
  return <em className={places > 0 ? "is-up" : "is-down"}> {places > 0 ? "▲" : "▼"}{Math.abs(places)}</em>;
}

export function PositionCard({ data, href }: { data: Data; href: string }) {
  const country = data?.country ? COUNTRIES.find((item) => item.alpha3.toLowerCase() === data.country)?.name ?? data.country.toUpperCase() : "All countries";
  return <article className="sx-card sx-positions">
    <header><div><h3>Position tracking</h3><small>{data ? `${country} · ${data.startDate && data.endDate ? `${day(data.startDate)} – ${day(data.endDate)}` : "saved report"}${data.generatedAt ? ` · updated ${day(data.generatedAt)}` : ""}` : "Your keyword positions from Search Console"}</small></div><Link href={href}>{data ? "View full report" : "Run report"}</Link></header>
    {!data ? <p className="sx-empty">No position report saved yet. Run it once to see visibility and keyword positions here.</p> : <div className="sx-positions-body">
      <div className="sx-positions-summary">
        <div><span>Top-10 impression share</span><RingScore value={data.visibility} suffix="%" label="Top-10 impression share" size={72} />{data.change !== null && data.change !== 0 && <em className={data.change > 0 ? "is-up" : "is-down"}>{data.change > 0 ? "+" : ""}{data.change} points</em>}<MiniArea values={data.trend} label="Daily top-10 impression share" /></div>
        <div><span>Tracked keywords in top 10</span><strong>{data.topTen}</strong><small>of {data.tracked} · new {data.entered} · lost {data.lost}</small></div>
      </div>
      {data.keywords.length ? <div className="aud-table-wrap"><table className="aud-table">
        <thead><tr><th>Keyword</th><th>Position</th><th>Impressions</th></tr></thead>
        <tbody>{data.keywords.map((row) => <tr key={row.keyword}><td>{row.keyword}</td><td>{row.position ?? "—"}<Moved now={row.position} before={row.previous} /></td><td>{row.impressions.toLocaleString("en-IN")}</td></tr>)}</tbody>
      </table></div> : <p className="sx-empty">Add primary keywords in website settings, then run the report again to track them here.</p>}
    </div>}
  </article>;
}
