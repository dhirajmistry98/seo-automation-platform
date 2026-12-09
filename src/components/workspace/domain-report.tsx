import Link from "next/link";
import type { Db } from "mongodb";
import { ColumnChart, LineChart } from "@/components/workspace/charts";
import { loadSiteOverview } from "@/lib/seo/site-overview-data";
import { anchorSummary, backlinkTotals, positioning, type AnchorRow, type BacklinkRow, type OverviewRow } from "@/lib/seo/domain-report";
import type { MentionSummary } from "@/lib/ai/visibility/metrics";
import { DomainSections } from "@/components/workspace/domain-sections";
import { DomainRefresh, SaveAuthority } from "@/components/workspace/domain-refresh";
import { intentSummary, linkSummary, queryIntent, type LinkRow } from "@/lib/seo/domain-sections";
import { rankingDistribution } from "@/lib/seo/site-overview";
import { loadAuthority } from "@/lib/seo/authority-data";
import { topCitedSources, type CheckResult } from "@/lib/ai/visibility/check";
import { isExcludedCompetitor } from "@/lib/seo/competitor-discovery";

const n = (value: number | null | undefined) => (typeof value === "number" ? value.toLocaleString("en-IN") : "—");
const day = (value: unknown) => (value ? new Date(String(value instanceof Date ? value.toISOString() : value)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

function Stat({ label, value, note, href }: { label: string; value: string; note: string; href: string }) {
  return <article className="gin-stat"><small>{label}</small><strong><Link href={href}>{value}</Link></strong><em>{note}</em></article>;
}

function PositioningMap({ points, own }: { points: ReturnType<typeof positioning>; own: string }) {
  const maxX = Math.max(1, ...points.map((p) => p.keywords)), maxY = Math.max(1, ...points.map((p) => p.traffic));
  return <svg viewBox="0 0 600 320" width="100%" role="img" aria-label={points.map((p) => `${p.domain}: ${p.keywords} organic keywords, ${p.traffic} organic traffic`).join("; ")}>
    <line x1="60" y1="270" x2="580" y2="270" stroke="currentColor" opacity=".3" /><line x1="60" y1="20" x2="60" y2="270" stroke="currentColor" opacity=".3" />
    <text x="580" y="305" textAnchor="end" fill="currentColor" fontSize="12">Organic keywords (max {n(maxX)}) →</text>
    <text x="8" y="14" fill="currentColor" fontSize="12">↑ Organic traffic (max {n(maxY)})</text>
    {points.map((p) => {
      const x = 60 + (p.keywords / maxX) * 480, y = 270 - (p.traffic / maxY) * 230;
      return <g key={p.domain}><circle cx={x} cy={y} r="9" fill={p.domain === own ? "#e8630a" : "#5b5bd6"} opacity=".85"><title>{`${p.domain}: ${n(p.keywords)} keywords, ${n(p.traffic)} traffic (${p.provider}, ${p.date})`}</title></circle><text x={x} y={y - 14} textAnchor="middle" fill="currentColor" fontSize="12">{p.domain}</text></g>;
    })}
  </svg>;
}

export async function DomainReport({ db, site }: { db: Db; site: { organizationId?: unknown; domain: string } }) {
  const scope = { organizationId: site.organizationId, websiteDomain: site.domain } as never;
  const research = (kind: string, extra: object = {}) => db.collection("seo_research_reports").find({ ...(scope as object), kind, ...extra } as never).sort({ fetchedAt: -1 }).limit(50);
  const [overview, backlinkReport, trendReports, pageReport, aiRun, authority, breakdowns, discovery, website] = await Promise.all([
    loadSiteOverview(db, site),
    research("import_backlinks", { targetDomain: site.domain }).limit(1).next(),
    research("import_overview").project({ targetDomain: 1, provider: 1, result: 1 }).toArray(),
    db.collection("google_search_console_reports").find({ ...(scope as object), dimension: "page", country: { $in: ["", null] } } as never).sort({ generatedAt: -1 }).limit(1).next(),
    db.collection("ai_visibility_runs").find(scope).sort({ createdAt: -1 }).limit(1).next(),
    db.collection("seo_authority_scores").find(scope).sort({ calculatedAt: -1 }).limit(1).next(),
    db.collection("seo_search_breakdowns").find(scope).limit(1).next(),
    research("competitors").limit(1).next(),
    db.collection("websites").findOne({ organizationId: site.organizationId, domain: site.domain } as never),
  ]);
  const live = website ? (await loadAuthority(db, website, site.domain)).result : null;
  const score = live?.score ?? (authority?.score as number | undefined);
  const search = overview.search;
  const links = backlinkReport ? backlinkTotals((backlinkReport.result ?? []) as BacklinkRow[]) : null;
  const anchors = backlinkReport ? anchorSummary((backlinkReport.result ?? []) as AnchorRow[], site.domain) : null;
  const linkNote = backlinkReport ? `${backlinkReport.provider || "Imported"} · ${day(backlinkReport.observedDate || backlinkReport.fetchedAt)}` : "Import a backlink CSV";
  const searchNote = search?.endDate ? `${day(search.startDate)} – ${day(search.endDate)}` : "Connect Search Console";
  const seen = Array.isArray(pageReport?.rows) ? pageReport.rows.length : null;
  const engines = Array.isArray(aiRun?.summary) ? (aiRun.summary as MentionSummary[]) : [];
  const points = positioning(trendReports as Array<{ targetDomain?: unknown; provider?: unknown; result?: OverviewRow[] }>);
  const history = overview.trends.search;
  const encoded = encodeURIComponent(site.domain);
  const searchHref = `/dashboard/search-insights?site=${encoded}`, importHref = `/dashboard/research/${encoded}#research-imports`, aiHref = `/dashboard/visibility/${encoded}`;
  const brand = [site.domain.replace(/^www\./, "").split(".")[0].toLowerCase()];
  // The synced breakdown holds up to 5,000 searches; the overview report stops at 250. Use the fuller list unless it is older.
  const range = breakdowns?.range as { startDate?: string; endDate?: string } | undefined;
  const synced = Array.isArray(breakdowns?.queries) && breakdowns.queries.length && String(range?.endDate ?? "") >= String(search?.endDate ?? "")
    ? (breakdowns.queries as Array<{ key: string; clicks: number; impressions: number; position: number }>).map((row) => ({ query: row.key, clicks: row.clicks, impressions: row.impressions, position: row.position }))
    : null;
  const queries = synced ?? search?.queries ?? [];
  const keywordCount = !queries.length && !search ? "—" : queries.length >= (synced ? 5000 : 250) ? `${n(queries.length)}+` : n(queries.length);
  const period = (from: unknown, to: unknown) => (from && to ? `${day(from)} – ${day(to)}` : "");
  const keywordPeriod = synced ? period(range?.startDate, range?.endDate) : period(search?.startDate, search?.endDate);
  const dist = queries.length ? rankingDistribution(queries) : null;
  const topQueries = [...queries].sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions).slice(0, 10).map((row) => ({ ...row, intent: queryIntent(row.query, brand) }));
  type Metric = { key: string; clicks: number; impressions: number; position: number };
  const most = (rows: unknown) => (Array.isArray(rows) ? [...rows as Metric[]].sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions).slice(0, 10) : []);
  const countries = most(breakdowns?.countries), pages = most(breakdowns?.pages);
  const cited = Array.isArray(aiRun?.results) ? topCitedSources(aiRun.results as CheckResult[], site.domain, 10) : [];
  const answered = engines.reduce((sum, row) => sum + row.answered, 0);
  const competitors = (Array.isArray(discovery?.result) ? discovery.result as Array<{ domain?: unknown; visibility?: unknown; sharedKeywords?: unknown }> : [])
    .flatMap((row) => typeof row.domain === "string" && !isExcludedCompetitor(row.domain)
      ? [{ domain: row.domain, visibility: typeof row.visibility === "number" ? row.visibility : null, topics: Array.isArray(row.sharedKeywords) ? row.sharedKeywords.map(String) : [] }] : [])
    .slice(0, 10);

  return <section className="workspace-panel gin" aria-label={`Domain report for ${site.domain}`}>
    <h3>SEO · {site.domain}</h3>
    <DomainRefresh domain={site.domain} syncedAt={breakdowns?.generatedAt instanceof Date ? breakdowns.generatedAt.toISOString() : null} hasSearch={Boolean(search)} />
    {typeof live?.score === "number" && live.score !== authority?.score && <SaveAuthority domain={site.domain} score={live.score} />}
    <div className="gin-grid">
      <Stat label="SEO Authority Index" value={n(score)} note={typeof live?.score === "number" ? `Our estimate out of 100 · confidence ${live.confidence}` : typeof score === "number" ? `Last calculated ${day(authority?.calculatedAt)}` : "Needs data, see below"} href={links ? `/dashboard/research/${encoded}` : importHref} />
      <Stat label="Organic clicks" value={n(search?.clicks)} note={searchNote} href={searchHref} />
      <Stat label="Organic keywords" value={keywordCount} note={keywordPeriod || searchNote} href={searchHref} />
      <Stat label="Pages seen in Google" value={n(seen)} note={seen === null ? "Run a Pages report in Search Console" : `${day(pageReport?.startDate)} – ${day(pageReport?.endDate)}`} href={`/dashboard/integrations?site=${encoded}`} />
      <Stat label="Referring domains" value={n(links?.referringDomains)} note={linkNote} href={importHref} />
      <Stat label="Backlinks" value={n(links?.backlinks)} note={linkNote} href={importHref} />
    </div>
    {live && live.score === null && <p className="gin-empty"><strong>To calculate the Authority Index, add:</strong> {live.missing.join("; ")}. {!links && <Link href={importHref}>Import a backlink CSV</Link>}</p>}
    {typeof live?.score === "number" && <p className="gin-empty">The Authority Index is SEO Studio&apos;s own estimate from your backlinks, search clicks and audit. It is not Semrush&apos;s or Google&apos;s score.{live.optional.length ? ` It would be more complete with ${live.optional.join(" and ")}.` : ""}</p>}
    <h3>AI search{aiRun?.createdAt ? ` · checked ${day(aiRun.createdAt)}` : ""}</h3>
    {engines.length ? <div className="gin-scroll"><table className="gin-table"><thead><tr><th>Engine</th><th>Answers</th><th>Mentions</th><th>Citations</th></tr></thead><tbody>{engines.map((row) => <tr key={row.engine}><td>{row.label}</td><td>{row.answered}</td><td>{row.mentioned}</td><td>{row.cited}</td></tr>)}</tbody></table></div> : <p className="gin-empty"><Link href={aiHref}>Run an AI answer check</Link></p>}
    <div className="gin-grid is-wide">
      <article className="gin-card"><LineChart points={history.map((row) => ({ label: day(row.date), value: row.clicks }))} label="Organic clicks by day" empty="No daily Search Console data yet." /></article>
      <article className="gin-card"><h3>Keywords by position</h3><ColumnChart label="Keywords by Google position" data={dist ? [{ label: "Top 3", value: dist.top3 }, { label: "4–10", value: dist.pos4to10 }, { label: "11–20", value: dist.pos11to20 }, { label: "21–50", value: dist.pos21to50 }, { label: "51–100", value: dist.pos51to100 }] : []} empty="No ranking data yet." /></article>
    </div>
    <h3>Anchor texts</h3>
    {anchors?.total ? <div className="gin-grid is-wide">
      <article className="gin-card"><h3>Anchor types</h3><ColumnChart label="Live backlinks by anchor type" data={[{ label: "Branded", value: anchors.kinds.branded }, { label: "URL", value: anchors.kinds.url }, { label: "Image", value: anchors.kinds.image }, { label: "Empty", value: anchors.kinds.empty }, { label: "Other text", value: anchors.kinds.other }]} /><p className="gin-empty">{anchors.distinct} different anchors across {anchors.total} live links ({linkNote}). A natural profile is mostly branded and URL anchors; many identical keyword anchors can look manipulative.</p></article>
      <article className="gin-card"><div className="gin-scroll"><table className="gin-table"><thead><tr><th>Anchor text</th><th>Links</th><th>Share</th></tr></thead><tbody>{anchors.anchors.map((row) => <tr key={row.text}><td>{row.text}</td><td>{row.links}</td><td>{row.share}%</td></tr>)}</tbody></table></div></article>
    </div> : <p className="gin-empty">{backlinkReport ? "The imported backlink file has no anchor text column." : <Link href={importHref}>Import a backlink CSV</Link>} to see anchor texts.</p>}
    <DomainSections queries={topQueries} intents={intentSummary(queries, brand)} countries={countries} pages={pages} cited={cited} competitors={competitors}
      links={backlinkReport ? linkSummary((backlinkReport.result ?? []) as LinkRow[]) : null}
      sources={{
        keywords: keywordPeriod ? `Search Console · ${keywordPeriod}` : "Search Console",
        breakdowns: range ? `Search Console · ${period(range.startDate, range.endDate)}` : "Search Console",
        ai: aiRun?.createdAt ? `Your AI check on ${day(aiRun.createdAt)} · ${n(answered)} answer${answered === 1 ? "" : "s"}${answered < 5 ? " (too few to judge)" : ""}` : "AI answer check",
        competitors: discovery?.fetchedAt ? `Google results searched on ${day(discovery.fetchedAt)}` : "Google results for your topics",
        links: linkNote,
      }}
      hrefs={{ search: searchHref, history: `/dashboard/google/history?site=${encoded}`, ai: aiHref, competitors: `/dashboard/search-insights?site=${encoded}&tab=competitors`, imports: importHref }} />
    <h3>Competitive positioning map</h3>
    {points.length ? <><PositioningMap points={points} own={site.domain} /><p className="gin-empty">{points.map((p) => `${p.domain}: ${p.provider}, ${p.date}`).join(" · ")}{points.length < 2 ? ". Import a competitor's domain history to compare." : ""}</p></> : <p className="gin-empty">Competitor traffic is not available from Google. <Link href={importHref}>Import domain trend history</Link> for your site and each competitor to draw this map.</p>}
  </section>;
}
