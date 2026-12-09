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
  competitors: Array<{ domain: string; visibility: number | null; topics: string[] }>;
  links: ReturnType<typeof linkSummary> | null;
  sources: { keywords: string; breakdowns: string; ai: string; competitors: string; links: string };
  hrefs: { search: string; history: string; ai: string; competitors: string; imports: string };
};

const n = (value: number) => value.toLocaleString("en-IN");
const place = (value: number) => (Math.round(value * 10) / 10).toString();
const countryName = (code: string) => (code.toLowerCase() === "zzz" ? "Unknown region" : COUNTRIES.find((item) => item.alpha3.toLowerCase() === code.toLowerCase())?.name ?? code.toUpperCase());
const intentTag = (intent: string) => <span className={`dom-tag is-${intent}`}>{intent.charAt(0).toUpperCase() + intent.slice(1)}</span>;
const bar = (share: number) => <span className="dom-bar"><span><i style={{ width: `${Math.min(100, share)}%` }} /></span><b>{share}%</b></span>;

/** A link shown as its path (the full address is in the tooltip), so long addresses stay on one line. */
function address(url: string, withHost = false) {
  if (!/^https?:\/\//.test(url)) return url || "—";
  let text = url;
  try {
    const parsed = new URL(url);
    const path = decodeURI(parsed.pathname);
    text = withHost ? `${parsed.hostname.replace(/^www\./, "")}${path === "/" ? "" : path}` : path === "/" ? "/ (home page)" : path;
  } catch { /* keep the address as it is */ }
  return <a className="dom-path" href={url} title={url} target="_blank" rel="noopener noreferrer">{text}</a>;
}

/** Columns after the first `text` ones hold numbers and line up on the right. */
function Section({ title, source, head, rows, empty, text = 1, full = false }: { title: string; source?: string; head: string[]; rows: ReactNode[][]; empty: ReactNode; text?: number; full?: boolean }) {
  const kind = (index: number) => (index < text ? undefined : "is-num");
  return <article className={`gin-card dom-card${full ? " is-full" : ""}`}>
    <header><h4>{title}</h4>{source && rows.length > 0 && <small>{source}</small>}</header>
    {rows.length
      ? <div className="gin-scroll"><table className="gin-table dom-table"><thead><tr>{head.map((cell, i) => <th key={cell} className={kind(i)}>{cell}</th>)}</tr></thead><tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j} className={kind(j)}>{cell}</td>)}</tr>)}</tbody></table></div>
      : <p className="gin-empty">{empty}</p>}
  </article>;
}

export function DomainSections({ queries, intents, countries, pages, cited, competitors, links, sources, hrefs }: Props) {
  return <>
    <h3>Organic research</h3>
    <div className="dom-grid">
      <Section full title="Top organic keywords" source={sources.keywords} text={2} head={["Keyword", "Intent", "Position", "Impressions", "Clicks"]} empty={<><Link href={hrefs.search}>Run a Search Console report</Link> to see keywords.</>}
        rows={queries.map((row) => [row.query, intentTag(row.intent), place(row.position), n(row.impressions), n(row.clicks)])} />
      <Section title="Keywords by intent" source="Judged from the words used" text={2} head={["Intent", "Share of keywords", "Keywords", "Clicks"]} empty="No keywords yet."
        rows={intents.some((row) => row.keywords) ? intents.map((row) => [intentTag(row.intent), bar(row.share), n(row.keywords), n(row.clicks)]) : []} />
      <Section title="Traffic by country" source={sources.breakdowns} head={["Country", "Clicks", "Impressions", "Position"]} empty={<><Link href={hrefs.history}>Sync search history</Link> to see countries.</>}
        rows={countries.map((row) => [countryName(row.key), n(row.clicks), n(row.impressions), place(row.position)])} />
      <Section full title="Top pages" source={sources.breakdowns} head={["Page", "Clicks", "Impressions", "Position"]} empty={<><Link href={hrefs.history}>Sync search history</Link> to see pages.</>}
        rows={pages.map((row) => [address(row.key), n(row.clicks), n(row.impressions), place(row.position)])} />
      <Section title="Main organic competitors" source={sources.competitors} head={["Competitor", "Visibility", "Topics"]} empty={<><Link href={hrefs.competitors}>Find competitors</Link> to list them.</>}
        rows={competitors.map((row) => [<a key="d" href={`https://${row.domain}`} title={row.topics.join(", ")} target="_blank" rel="noopener noreferrer">{row.domain}</a>, row.visibility === null ? "—" : `${row.visibility}/100`, <span key="t" title={row.topics.join(", ")}>{row.topics.length}</span>])} />
      <Section title="Top cited sources in AI answers" source={sources.ai} head={["Website", "Answers citing it"]} empty={<><Link href={hrefs.ai}>Run an AI check</Link> to see which websites AI cites.</>}
        rows={cited.map((row) => [row.isYou ? <strong key="you">{row.host} (you)</strong> : row.host, n(row.answers)])} />
    </div>
    <h3>Backlinks</h3>
    {links?.total ? <div className="dom-grid">
      <Section title="Follow and nofollow" source={sources.links} head={["Type", "Links"]} empty="" rows={[["Follow", n(links.follow)], ["Nofollow", n(links.nofollow)], ["Not stated", n(links.total - links.follow - links.nofollow)]]} />
      <Section title="Referring domains" source={sources.links} head={["Domain", "Backlinks"]} empty="" rows={links.domains.map((row) => [row.name, n(row.links)])} />
      <Section full title="Backlinks" source={sources.links} text={4} head={["From", "Anchor", "To", "Type"]} empty="" rows={links.links.map((row) => [address(row.source, true), row.anchor || "—", address(row.target), row.type])} />
      <Section full title="Most linked pages" source={sources.links} head={["Page", "Domains", "Backlinks"]} empty="" rows={links.pages.map((row) => [address(row.name), n(row.domains), n(row.links)])} />
    </div> : <p className="gin-empty"><Link href={hrefs.imports}>Import a backlink CSV</Link> to see linking pages, referring domains and most linked pages.</p>}
    <p className="gin-empty">Google hides rare searches for privacy, so keyword clicks add up to less than total organic clicks. Search volume, cost per click, paid traffic and competitors&apos; traffic need a paid data provider and are not shown.</p>
  </>;
}
