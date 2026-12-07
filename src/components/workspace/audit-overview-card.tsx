import Link from "next/link";
import { LineChart, RingScore } from "@/components/workspace/charts";
import type { loadAuditOverview } from "@/lib/seo/audit-overview-data";
import { consoleUrl } from "@/lib/google/console";

type Data = NonNullable<Awaited<ReturnType<typeof loadAuditOverview>>>;

const tone = (value: number | null) => (value === null ? "none" : value >= 80 ? "good" : value >= 50 ? "ok" : "bad");
const when = (value: Date | null) => (value ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(value) : "—");
function Delta({ value }: { value: number | null }) {
  if (value === null || value === 0) return <small className="aud-delta">{value === 0 ? "no change" : "no earlier result to compare"}</small>;
  return <small className={`aud-delta ${value < 0 ? "is-better" : "is-worse"}`}>{value > 0 ? "+" : ""}{value} since last crawl</small>;
}

type RadarMetric = { label: string; score: number | null; source: string };
function AuditRadar({ metrics }: { metrics: RadarMetric[] }) {
  const cx = 180, cy = 132, radius = 78;
  const point = (index: number, ratio: number) => {
    const angle = Math.PI * 2 * index / metrics.length - Math.PI / 2;
    return [cx + Math.cos(angle) * radius * ratio, cy + Math.sin(angle) * radius * ratio] as const;
  };
  const ringPoints = (ratio: number) => metrics.map((_, index) => point(index, ratio).join(",")).join(" ");
  const positions = metrics.map((metric, index) => metric.score === null ? null : point(index, Math.max(0, Math.min(100, metric.score)) / 100));
  const complete = positions.every((position) => position !== null);
  const labelPoint = (index: number) => {
    const angle = Math.PI * 2 * index / metrics.length - Math.PI / 2;
    return [cx + Math.cos(angle) * (radius + 25), cy + Math.sin(angle) * (radius + 25)] as const;
  };
  const label = metrics.map((metric) => `${metric.label} ${metric.score === null ? "not available" : `${metric.score} out of 100`}`).join(", ");
  return <svg className="aud-radar" viewBox="0 0 360 265" role="img" aria-label={`Audit category scores: ${label}`}>
    {[0.25, 0.5, 0.75, 1].map((ring) => <polygon key={ring} className="aud-radar-grid" points={ringPoints(ring)} />)}
    {metrics.map((metric, index) => {
      const [x, y] = point(index, 1);
      const [tx, ty] = labelPoint(index);
      const textAnchor = Math.abs(tx - cx) < 12 ? "middle" : tx > cx ? "start" : "end";
      return <g key={metric.label}><line className="aud-radar-grid" x1={cx} y1={cy} x2={x} y2={y} /><text className="aud-radar-label" x={tx} y={ty + 4} textAnchor={textAnchor}>{metric.label}</text></g>;
    })}
    {complete && <polygon className="aud-radar-area" points={positions.map((position) => (position as readonly [number, number]).join(",")).join(" ")} />}
    {positions.map((position, index) => position && <circle key={metrics[index].label} className="aud-radar-dot" cx={position[0]} cy={position[1]} r="4"><title>{`${metrics[index].label}: ${metrics[index].score}/100`}</title></circle>)}
  </svg>;
}

export function AuditOverviewCard({ domain, data }: { domain: string; data: Data }) {
  const { overview, counts, speed } = data;
  const { breakdown, themes, topIssues, deltas, total } = overview;
  const rows = [
    { label: "Healthy", value: breakdown.healthy, tone: "good" }, { label: "Have issues", value: breakdown.issues, tone: "warn" },
    { label: "Broken", value: breakdown.broken, tone: "bad" }, { label: "Redirects", value: breakdown.redirect, tone: "info" }, { label: "Blocked by robots.txt (not crawled)", value: breakdown.blocked, tone: "muted" },
  ];
  const sum = rows.reduce((acc, row) => acc + row.value, 0) || 1;
  const compareRows = [
    { label: "Site health", current: data.score, previous: data.previousScore, change: data.previousScore === null ? null : data.score - data.previousScore, unit: " pts", higherIsBetter: true },
    { label: "Errors", current: counts.critical, previous: deltas ? counts.critical - deltas.critical : null, change: deltas?.critical ?? null, unit: "", higherIsBetter: false },
    { label: "Warnings", current: counts.warning, previous: deltas ? counts.warning - deltas.warning : null, change: deltas?.warning ?? null, unit: "", higherIsBetter: false },
    { label: "Notices", current: counts.notice, previous: deltas ? counts.notice - deltas.notice : null, change: deltas?.notice ?? null, unit: "", higherIsBetter: false },
  ];
  const radar: RadarMetric[] = [
    { label: "On-page SEO", score: data.radar.onPage, source: "Latest technical crawl" },
    { label: "GEO", score: data.radar.geo, source: data.geoCalculatedAt ? "Latest GEO readiness scan" : "Run GEO readiness" },
    { label: "Links", score: data.radar.links, source: "Internal-link checks in latest crawl" },
    { label: "Usability", score: data.radar.usability, source: data.radar.usability === null ? "Run mobile PageSpeed" : "Mobile PageSpeed accessibility proxy" },
    { label: "Performance", score: data.radar.performance, source: data.radar.performance === null ? "Run mobile PageSpeed" : "Mobile PageSpeed" },
  ];
  const geography = data.backlinkGeographies;
  const maxGeography = geography.top[0]?.referringDomains || 1;
  return <section className="aud" id="audit-overview" aria-label={`Site audit overview for ${domain}`}>
    <nav className="aud-nav" aria-label="Audit report sections">
      <a href="#audit-overview">Overview</a><a href="#audit-issues">Issues</a><a href="#audit-crawled-pages">Crawled Pages</a><a href="#audit-statistics">Statistics</a><a href="#audit-compare">Compare Crawls</a><a href="#audit-progress">Progress</a>
    </nav>
    <header className="aud-head"><div><p className="workspace-eyebrow"><span /> SITE AUDIT</p><h2>{domain}</h2></div>
      <p>Saved crawl from {when(data.completedAt)} · {data.pageCount} page{data.pageCount === 1 ? "" : "s"} crawled{data.pagesSampled < data.pageCount ? ` (showing the first ${data.pagesSampled})` : ""}. <a href="#audit-progress">Run audit again to check the live site.</a></p></header>

    {data.scoreVersion !== "seo-health-v4" && <p className="aud-sub" role="status">This saved report uses an earlier scoring method. Run a new audit to calculate the observed clean-page rate.</p>}

    <div className="aud-top" id="audit-statistics">
      <article className="aud-card aud-health">
        <h3>Site health</h3>
        <div className={`aud-gauge tone-${tone(data.score)}`} style={{ "--p": data.score } as React.CSSProperties} role="img" aria-label={`Site health ${data.score} out of 100`}><div><strong>{data.score}%</strong></div></div>
        {data.scoreVersion === "seo-health-v4" && data.cleanPages !== null && <small>{data.cleanPages} of {data.pageCount} crawled pages passed</small>}
        <small>{data.previousScore === null ? "No earlier result to compare" : `${data.score - data.previousScore >= 0 ? "+" : ""}${data.score - data.previousScore} since last crawl`}</small>
        <small>Share of crawled pages without a critical error or warning. Notices and Search rankings are not part of this score.</small>
      </article>
      <div className="aud-tiles">
        <article className="aud-card aud-tile is-error"><h3>Critical errors</h3><strong>{counts.critical}</strong><Delta value={deltas?.critical ?? null} /></article>
        <article className="aud-card aud-tile is-warn"><h3>Warnings</h3><strong>{counts.warning}</strong><Delta value={deltas?.warning ?? null} /></article>
        <article className="aud-card aud-tile is-info"><h3>Notices</h3><strong>{counts.notice}</strong><Delta value={deltas?.notice ?? null} /></article>
      </div>
    </div>
    <p className="aud-sub">These are findings on crawled pages, not live counters. One rule can appear on several pages; 0 critical errors can still mean there are warnings to fix.</p>

    <article className="aud-card">
      <h3>Thematic reports</h3>
      <p className="aud-sub">Each applicable score is the share of crawled pages with no issue in that area. International SEO is not scored when no alternate-language links were detected.</p>
      <ul className="aud-themes">
        {themes.map((theme) => <li key={theme.key}><RingScore value={theme.percent} suffix="%" label={theme.label} size={58} /><div><strong>{theme.label}</strong><small>{theme.percent === null ? total && theme.key === "international" ? "Not applicable · no hreflang alternates detected" : "No pages crawled" : theme.pagesWithIssues === 0 ? "No issues found" : `${theme.pagesWithIssues} of ${total} pages affected`}</small></div></li>)}
        <li><RingScore value={speed.mobile} suffix="%" label="Mobile speed" size={58} /><div><strong>Mobile speed</strong><small>{speed.mobile === null ? "Run a PageSpeed check" : "Google PageSpeed score"}</small></div></li>
        <li><RingScore value={speed.desktop} suffix="%" label="Desktop speed" size={58} /><div><strong>Desktop speed</strong><small>{speed.desktop === null ? "Run a PageSpeed check" : "Google PageSpeed score"}</small></div></li>
      </ul>
    </article>

    <article className="aud-card aud-radar-card">
      <div><h3>SEO health by category</h3><p className="aud-sub">On-page SEO and Links use crawl checks; GEO uses the readiness scan; Usability uses mobile PageSpeed accessibility as a proxy; Performance uses its mobile score. Missing sources stay blank.</p></div>
      <div className="aud-radar-layout">
        <AuditRadar metrics={radar} />
        <ul className="aud-radar-legend">{radar.map((metric) => <li key={metric.label}><span><i className={metric.score === null ? "is-empty" : ""} />{metric.label}</span><strong>{metric.score === null ? "—" : `${metric.score}/100`}</strong><small>{metric.source}</small></li>)}</ul>
      </div>
    </article>

    <section className="aud-recommendations" aria-labelledby="aud-recommendations-title">
      <header><p className="workspace-eyebrow"><span /> RECOMMENDATIONS</p><h3 id="aud-recommendations-title">What to improve next</h3><p>Priorities below are based on the latest saved crawl and connected data.</p></header>
      <div className="aud-recommendation-grid">
        <article className="aud-card">
          <h3>Technical and GEO priorities</h3>
          {topIssues.length ? <ol className="aud-rec-list">{topIssues.slice(0, 3).map((issue) => <li key={issue.ruleId}><div><span className={`aud-sev is-${issue.severity}`}>{issue.severity === "critical" ? "Error" : issue.severity === "warning" ? "Warning" : "Notice"}</span><strong>{issue.title}</strong><small>{issue.pages} affected page{issue.pages === 1 ? "" : "s"}</small></div><p>{issue.recommendation || "Open this issue in the audit findings below to review its evidence and fix steps."}</p></li>)}</ol> : <p className="aud-sub">No crawl issues were found in the latest report.</p>}
          {data.geoSignals.length ? <div className="aud-geo-recs"><h4>GEO readiness</h4><ul>{data.geoSignals.map((signal) => <li key={signal.label}><strong>{signal.label}</strong><small>{signal.evidence}</small><p>{signal.recommendation}</p></li>)}</ul></div> : data.geoCalculatedAt ? <p className="aud-sub">The latest GEO readiness report has no improvement items.</p> : <p className="aud-sub">Run GEO readiness to add recommendations about entity signals, authorship and answer structure.</p>}
        </article>
        <article className="aud-card aud-geography-card">
          <h3>Top Referring Domain Geographies</h3>
          {geography.top.length ? <>
            <p className="aud-sub">{geography.taggedDomains} of {geography.totalDomains} distinct referring domains in the latest {geography.provider || "imported"} export include country data{geography.observedDate ? ` · observed ${geography.observedDate}` : ""}.</p>
            <p className="aud-sub">Saved search market: {geography.searchMarket || "not set"}.</p>
            <ul className="aud-country-list">{geography.top.map((item) => <li key={item.country}><span>{item.country}</span><i><b style={{ width: `${Math.max(4, item.referringDomains / maxGeography * 100)}%` }} /></i><strong>{item.referringDomains}</strong></li>)}</ul>
            {geography.unknownDomains > 0 && <p className="aud-sub">Country not supplied for {geography.unknownDomains} referring domain{geography.unknownDomains === 1 ? "" : "s"}.</p>}
            <p className="aud-rec-improvement"><strong>Improvement:</strong> {geography.searchMarket ? `Compare this mix with your saved search market (${geography.searchMarket}). Where relevant coverage is thin, pursue editorial mentions and local resource links from reputable sites; avoid unrelated or paid links.` : "Set your search market in website settings, then compare it with this mix. Where relevant coverage is thin, pursue editorial mentions and local resource links from reputable sites; avoid unrelated or paid links."}</p>
            {!geography.searchMarket && <Link className="aud-rec-link" href={`/dashboard/websites/${encodeURIComponent(domain)}`}>Set search market</Link>}
          </> : <>
            <p className="aud-sub">{geography.importedRows ? `The latest backlink export has ${geography.totalDomains} distinct referring domains, but no source-country values.` : geography.savedChecks ? `${geography.savedChecks} saved backlink checks do not include source-country data.` : "No backlink export with referring-domain country data is saved yet."}</p>
            <p className="aud-rec-improvement"><strong>Next step:</strong> Import a backlink CSV with a <code>Source country</code> column. Site Audit will group distinct referring domains by the supplied country; it will not guess location from a domain ending.</p>
            <Link className="aud-rec-link" href={`/dashboard/research/${encodeURIComponent(domain)}#research-imports`}>Import backlink data</Link>
          </>}
        </article>
      </div>
      <article className="aud-card aud-expert">
        <header><p className="workspace-eyebrow"><span /> NEXT STEPS</p><h3>What an expert would still do</h3><p>Keep these follow-ups alongside the crawl fixes and connected-data recommendations above.</p></header>
        <ol className="aud-expert-list">
          <li><div><strong>Submit your sitemap and request indexing</strong><p>Send the sitemap in Search Console, then inspect each new or changed page and request indexing.</p></div><span className="aud-expert-links"><a href={consoleUrl("sitemaps", `sc-domain:${domain}`)} target="_blank" rel="noopener noreferrer">Open Sitemaps ↗</a><a href={consoleUrl("inspect", `sc-domain:${domain}`)} target="_blank" rel="noopener noreferrer">Inspect URLs ↗</a></span></li>
          <li><div><strong>Link new pages from your homepage and blog</strong><p>Add relevant internal links so visitors and crawlers can discover the new pages.</p></div><Link href={`/dashboard/websites/${encodeURIComponent(domain)}`}>Website settings</Link></li>
          <li><div><strong>Review your backlink coverage</strong><p>Compare referring domains with your search market and pursue relevant editorial mentions where useful.</p></div><Link href={`/dashboard/research/${encodeURIComponent(domain)}#research-imports`}>Review backlink data</Link></li>
          <li><div><strong>Track conversions</strong><p>Measure whether organic visits lead to signups, so you can prioritize pages that bring qualified traffic.</p></div><Link href={`/dashboard/integrations?site=${encodeURIComponent(domain)}`}>Review integrations</Link></li>
        </ol>
      </article>
    </section>

    <div className="aud-split">
      <article className="aud-card" id="audit-crawled-pages">
        <h3>Crawled Pages</h3>
        <div className="aud-crawl-total"><strong>{data.pageCount}</strong><span>pages crawled</span><small>{data.pagesSampled < data.pageCount ? `Status breakdown uses ${data.pagesSampled} stored page details.` : "Latest completed crawl"}</small></div>
        <div className="aud-stack" role="img" aria-label={rows.map((row) => `${row.label} ${row.value}`).join(", ")}>{rows.filter((row) => row.value > 0).map((row) => <i key={row.label} className={`tone-${row.tone}`} style={{ width: `${(row.value / sum) * 100}%` }} />)}</div>
        <ul className="aud-legend">{rows.map((row) => <li key={row.label}><i className={`tone-${row.tone}`} />{row.label}<small>{Math.round((row.value / sum) * 100)}%</small><b>{row.value}</b></li>)}</ul>
      </article>
      <article className="aud-card">
        <h3>Health over time</h3>
        <LineChart points={data.history.map((point) => ({ label: new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(point.date), value: point.score }))} label="Site health score by crawl" unit="%" empty="Run a crawl to start the history." />
      </article>
    </div>

    <article className="aud-card aud-compare" id="audit-compare">
      <h3>Compare Crawls</h3>
      {deltas ? <>
        <p className="aud-sub">Latest crawl: {when(data.completedAt)} · Previous crawl: {when(data.previousCompletedAt)}</p>
        <div className="aud-table-wrap"><table className="aud-table"><thead><tr><th>Metric</th><th>Previous</th><th>Latest</th><th>Change</th></tr></thead><tbody>
          {compareRows.map((row) => {
            const improved = row.change !== null && (row.higherIsBetter ? row.change >= 0 : row.change <= 0);
            const change = row.change === null ? "—" : `${row.change > 0 ? "+" : ""}${row.change}${row.unit}`;
            return <tr key={row.label}><td>{row.label}</td><td>{row.previous ?? "—"}</td><td>{row.current}</td><td><span className={`aud-compare-change${row.change === null ? " is-empty" : improved ? " is-better" : " is-worse"}`}>{change}</span></td></tr>;
          })}
        </tbody></table></div>
      </> : <p className="aud-sub">A crawl comparison will appear after this site has a second completed audit.</p>}
    </article>

    <article className="aud-card" id="audit-issues">
      <h3>Top issues</h3>
      {topIssues.length === 0 ? <p className="aud-sub">No issues found in this crawl.</p> : <div className="aud-table-wrap"><table className="aud-table">
        <thead><tr><th>Issue</th><th>Type</th><th>Pages</th><th>How to fix</th></tr></thead>
        <tbody>{topIssues.map((issue) => <tr key={issue.ruleId}><td>{issue.title}</td><td><span className={`aud-sev is-${issue.severity}`}>{issue.severity === "critical" ? "Error" : issue.severity === "warning" ? "Warning" : "Notice"}</span></td><td>{issue.pages}</td><td>{issue.recommendation || "Review the affected pages, correct this issue, then run another crawl to verify the fix."}</td></tr>)}</tbody>
      </table></div>}
      <p className="aud-sub"><a href="#audit-issue-actions">Review all saved findings by severity</a> to see affected pages and verify fixes. <Link href={`/dashboard/websites/${encodeURIComponent(domain)}`}>Website settings</Link></p>
    </article>
  </section>;
}
