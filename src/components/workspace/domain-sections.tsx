import Link from "next/link";
import type { ReactNode } from "react";
import { COUNTRIES } from "@/lib/seo/countries";
import type { intentSummary, linkSummary } from "@/lib/seo/domain-sections";

type Metric = { key: string; clicks: number; impressions: number; position: number };
type Props = {
  queries: Array<{ query: string; clicks: number; impressions: number; position: number; intent: string }>;
  intents: ReturnType<typeof intentSummary>;
  countries: Metric[];
  pages: Metric[];
  cited: Array<{ host: string; answers: number; isYou: boolean }>;
  competitors: Array<{ domain: string; visibility: number | null; topics: number }>;
  links: ReturnType<typeof linkSummary> | null;
  hrefs: { search: string; history: string; ai: string; competitors: string; imports: string };
};

const n = (value: number) => value.toLocaleString("en-IN");
const place = (value: number) => (Math.round(value * 10) / 10).toString();
const countryName = (code: string) => COUNTRIES.find((item) => item.alpha3.toLowerCase() === code.toLowerCase())?.name ?? code.toUpperCase();
const external = (url: string) => (/^https?:\/\//.test(url) ? <a href={url} target="_blank" rel="noopener noreferrer">{url}</a> : url);

function Section({ title, head, rows, empty }: { title: string; head: string[]; rows: ReactNode[][]; empty: ReactNode }) {
  return <article className="gin-card"><h3>{title}</h3>{rows.length
    ? <div className="gin-scroll"><table className="gin-table"><thead><tr>{head.map((cell) => <th key={cell}>{cell}</th>)}</tr></thead><tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody></table></div>
    : <p className="gin-empty">{empty}</p>}</article>;
}

export function DomainSections({ queries, intents, countries, pages, cited, competitors, links, hrefs }: Props) {
  const importLink = <Link href={hrefs.imports}>Import a backlink CSV</Link>;
  return <>
    <h3>Organic research</h3>
    <div className="gin-grid is-wide">
      <Section title="Top organic keywords" head={["Keyword", "Intent", "Position", "Impressions", "Clicks"]} empty={<><Link href={hrefs.search}>Run a Search Console report</Link> to see keywords.</>}
        rows={queries.map((row) => [row.query, row.intent, place(row.position), n(row.impressions), n(row.clicks)])} />
      <Section title="Keywords by intent" head={["Intent", "Share", "Keywords", "Clicks"]} empty="No keywords yet."
        rows={intents.some((row) => row.keywords) ? intents.map((row) => [row.intent, `${row.share}%`, n(row.keywords), n(row.clicks)]) : []} />
      <Section title="Traffic by country" head={["Country", "Clicks", "Impressions", "Position"]} empty={<><Link href={hrefs.history}>Sync search history</Link> to see countries.</>}
        rows={countries.map((row) => [countryName(row.key), n(row.clicks), n(row.impressions), place(row.position)])} />
      <Section title="Top pages" head={["Page", "Clicks", "Impressions", "Position"]} empty={<><Link href={hrefs.history}>Sync search history</Link> to see pages.</>}
        rows={pages.map((row) => [external(row.key), n(row.clicks), n(row.impressions), place(row.position)])} />
      <Section title="Top cited sources in AI answers" head={["Website", "Answers citing it"]} empty={<><Link href={hrefs.ai}>Run an AI check</Link> to see which websites AI cites.</>}
        rows={cited.map((row) => [row.isYou ? `${row.host} (you)` : row.host, n(row.answers)])} />
      <Section title="Main organic competitors" head={["Competitor", "Visibility", "Shared topics"]} empty={<><Link href={hrefs.competitors}>Find competitors</Link> to list them.</>}
        rows={competitors.map((row) => [external(`https://${row.domain}`), row.visibility ?? "—", n(row.topics)])} />
    </div>
    <h3>Backlinks</h3>
    {links?.total ? <div className="gin-grid is-wide">
      <Section title="Follow and nofollow" head={["Type", "Links"]} empty="" rows={[["Follow", n(links.follow)], ["Nofollow", n(links.nofollow)], ["Not stated", n(links.total - links.follow - links.nofollow)]]} />
      <Section title="Referring domains" head={["Domain", "Backlinks"]} empty="" rows={links.domains.map((row) => [row.name, n(row.links)])} />
      <Section title="Backlinks" head={["From", "Anchor", "To", "Type"]} empty="" rows={links.links.map((row) => [external(row.source), row.anchor || "—", external(row.target), row.type])} />
      <Section title="Most linked pages" head={["Page", "Domains", "Backlinks"]} empty="" rows={links.pages.map((row) => [external(row.name), n(row.domains), n(row.links)])} />
    </div> : <p className="gin-empty">{importLink} to see linking pages, referring domains and most linked pages.</p>}
    <p className="gin-empty">Keyword figures are from Google Search Console and intent is judged from the words used. Search volume, cost per click, paid traffic and competitors&apos; traffic need a paid data provider and are not shown.</p>
  </>;
}
