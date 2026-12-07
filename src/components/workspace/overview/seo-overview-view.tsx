import Link from "next/link";
import { ColumnChart, DonutChart, MiniArea, RingScore } from "@/components/workspace/charts";
import { SearchConsoleAutoSync } from "@/components/workspace/search-console-autosync";
import { type ExplorerTab } from "@/components/workspace/trend-explorer";
import { OverviewTrends } from "@/components/workspace/overview-trends";
import { PagesToImprove } from "@/components/workspace/pages-to-improve";
import { IdeasCard } from "@/components/workspace/overview/ideas-card";
import { TopKeywordsTable } from "@/components/workspace/top-keywords-table";
import { defaultReportRange } from "@/lib/integrations/google-reports";
import type { loadOverviewTrends } from "@/lib/seo/overview-trends";
import type { SiteOverview } from "@/lib/seo/site-overview";

const fmt = (value: number | null | undefined, digits = 1) => (typeof value === "number" ? value.toLocaleString("en-IN", { maximumFractionDigits: digits }) : "—");
const badge = (score: number | null): { text: string; tone: "good" | "ok" | "bad" | "none" } => (score === null ? { text: "No data", tone: "none" } : score >= 80 ? { text: "Good", tone: "good" } : score >= 50 ? { text: "Fair", tone: "ok" } : { text: "Low", tone: "bad" });
const t = (value: string | Date) => new Date(value).getTime();
/** Saved Google figures are refreshed once they are a day old. */
const isOld = (fetchedAt: string | Date | null) => !fetchedAt || Date.now() - new Date(fetchedAt).getTime() > 24 * 3_600_000;
const label = (value: string | Date) => new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const full = (value: string | Date) => new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const reportDate = (value: string) => new Date(`${value}T00:00:00.000Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
function Row({ name, value, href }: { name: string; value: string | number; href?: string }) {
  const content = <><span>{name}</span><b>{value}</b></>;
  return href ? <Link className="sx-row sx-row-link" href={href}>{content}</Link> : <div className="sx-row">{content}</div>;
}
function Card({ title, hint, action, children }: { title: string; hint?: string; action?: { href: string; label: string }; children: React.ReactNode }) {
  return <article className="sx-card"><header><div><h3>{title}</h3>{hint && <small>{hint}</small>}</div>{action && <Link href={action.href}>{action.label}</Link>}</header>{children}</article>;
}

export function SeoOverviewView({ domain, o, trendData, canConnect }: { domain: string; o: SiteOverview; trendData?: Awaited<ReturnType<typeof loadOverviewTrends>>; canConnect: boolean }) {
  const s = o.scores, search = o.search, history = o.trends.search;
  const latestSearchDate = defaultReportRange(28, 3).endDate;
  const searchNeedsRefresh = !search || !history.length || isOld(search.fetchedAt) || !search.endDate || search.endDate < latestSearchDate;
  const site = encodeURIComponent(domain);
  const searchHref = `/dashboard/search-insights?site=${site}`;
  const visibilityHref = `/dashboard/visibility/${site}`;
  const auditHref = `/dashboard/tools/audit?site=${site}`;
  const speedHref = `/dashboard/tools/pagespeed?site=${site}`;
  const reportHref = `/dashboard/report/${site}`;
  const vis = badge(s.searchVisibility), ai = badge(s.aiVisibility), health = badge(s.health);
  const tabs: ExplorerTab[] = [
    { key: "search", label: "Search Console", emptyText: "No Search Console data yet.", emptyHref: "/dashboard/integrations", emptyLabel: "Connect Search Console",
      series: [
        { key: "clicks", label: "Clicks", color: "var(--data-traffic, #c95400)", axis: "left", defaultOn: true, points: history.map((row) => ({ t: t(row.date), label: label(row.date), value: row.clicks })) },
        { key: "impressions", label: "Impressions", color: "var(--data-keywords, #087f75)", axis: "right", defaultOn: true, points: history.map((row) => ({ t: t(row.date), label: label(row.date), value: row.impressions })) },
        { key: "keywords", label: "Keywords", color: "var(--data-domains, #2466bd)", axis: "left", defaultOn: false, points: history.flatMap((row) => typeof row.keywords === "number" ? [{ t: t(row.date), label: label(row.date), value: row.keywords }] : []) },
      ] },
    { key: "scores", label: "Scores", emptyText: "No audit or speed test saved yet.", emptyHref: "/dashboard/tools/audit", emptyLabel: "Run a site audit",
      series: [
        { key: "health", label: "Website health", color: "var(--data-keywords, #087f75)", axis: "left", defaultOn: true, points: o.trends.health.map((row) => ({ t: t(row.date), label: label(row.date), value: row.score })) },
        { key: "speed", label: "Page speed", color: "var(--data-traffic, #c95400)", axis: "left", defaultOn: true, points: o.trends.speed.map((row) => ({ t: t(row.date), label: label(row.date), value: row.performance })) },
      ] },
  ];
  const dist = search?.distribution;
  const distRows = dist ? [{ label: "Top 3", value: dist.top3 }, { label: "4–10", value: dist.pos4to10 }, { label: "11–20", value: dist.pos11to20 }, { label: "21–50", value: dist.pos21to50 }, { label: "51–100", value: dist.pos51to100 }] : [];
  const topTenKeywords = search?.queries.filter((row) => row.position <= 10).length ?? 0;
  const keywordRows = (search?.queries ?? []).slice().sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions).slice(0, 10).map((row) => ({ keyword: row.query, clicks: row.clicks, impressions: row.impressions, ctr: row.impressions ? row.clicks / row.impressions : 0, position: row.position }));
  const metricsOf = (device: "mobile" | "desktop") => Object.entries(o.speed.metrics?.[device] ?? {});
  return <div className="sx">
    {searchNeedsRefresh && <SearchConsoleAutoSync domain={domain} refreshing={Boolean(search)} refreshKey={latestSearchDate} canConnect={canConnect} />}
    {search && <p className="sx-hint">Search figures: {search.startDate && search.endDate ? `${reportDate(search.startDate)} to ${reportDate(search.endDate)}` : "saved report"}{search.fetchedAt ? ` · updated ${label(search.fetchedAt)}` : ""}</p>}
    <section className="sx-kpis" aria-label="Key metrics">
      <div className="sx-kpi"><span>Search clicks</span><Link className="sx-big sx-big-link" href={searchHref} aria-label="Open Search Console position tracking"><b>{search ? fmt(search.clicks, 0) : "—"}</b></Link>{search ? <Row name="Reported queries" value={fmt(search.keywords, 0)} href={searchHref} /> : <p className="sx-hint">Connect Search Console</p>}<MiniArea values={history.map((row) => row.clicks)} label="Clicks over time" /></div>
      <div className="sx-kpi"><span>Top-10 query impression share</span><Link className="sx-big sx-big-link" href={searchHref} aria-label="Open Search Console query report"><b>{s.searchVisibility === null ? "—" : `${s.searchVisibility}%`}</b><i className="sx-badge" data-tone={vis.tone}>{vis.text}</i></Link>{search ? <><Row name="Average position" value={fmt(search.averagePosition)} href={searchHref} /><Row name="Click-through rate" value={`${search.ctr}%`} href={searchHref} /><Row name="Impressions" value={fmt(search.impressions, 0)} href={searchHref} />{search.endDate && <p className="sx-hint">Data to {reportDate(search.endDate)}</p>}</> : <p className="sx-hint">Needs Search Console query data</p>}</div>
      <div className="sx-kpi"><span>AI mention rate</span><Link className="sx-big sx-big-link" href={visibilityHref} aria-label="Open AI answer checks"><b>{s.aiVisibility === null ? "—" : `${s.aiVisibility}%`}</b><i className="sx-badge" data-tone={ai.tone}>{ai.text}</i></Link>{o.ai.answers ? <><Row name="Mentions in sampled answers" value={`${o.ai.answers.mentioned}/${o.ai.answers.answered}`} href={visibilityHref} /><Row name="Cites your site" value={`${o.ai.answers.cited}/${o.ai.answers.answered}`} href={visibilityHref} /><p className="sx-hint">{o.ai.answers.platforms?.map((item) => item.label).join(", ") || "AI provider"}{o.ai.answers.checkedAt ? ` · checked ${new Date(o.ai.answers.checkedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}` : ""}</p></> : <p className="sx-hint">Run an AI answer check</p>}{o.ai.readiness && <Row name="Crawl readiness" value={s.readiness ?? "—"} href={visibilityHref} />}</div>
      <div className="sx-kpi"><span>Measured sources</span><Link className="sx-big sx-big-link" href={reportHref} aria-label="Open source-backed report"><b>{s.sourcesAvailable}/{s.sourcesTotal}</b></Link><p className="sx-hint">As of {full(new Date())}</p></div>
      <div className="sx-kpi sx-kpi-ring"><span>Site health</span><div className="sx-ring-row"><Link className="sx-ring-link" href={auditHref} aria-label="Open site audit"><RingScore value={s.health} suffix="%" label="Website health" size={72} /></Link><div><i className="sx-badge" data-tone={health.tone}>{health.text}</i></div></div>{o.technical && <><Row name="Errors" value={o.technical.counts.critical} href={auditHref} /><Row name="Warnings" value={o.technical.counts.warning} href={auditHref} /><p className="sx-hint">{o.technical.cleanPages !== null ? `${o.technical.cleanPages}/${o.technical.pageCount} pages passed` : `${o.technical.pageCount} pages crawled`}{o.technical.completedAt ? ` · ${full(o.technical.completedAt)}` : ""}</p></>}</div>
    </section>

    <section className="sx-panel"><OverviewTrends domain={domain} imports={trendData?.imports || []} scores={tabs[1]} today={new Date().toISOString().slice(0, 10)} gaProperty={trendData?.gaProperty} canConnect={canConnect} /></section>

    <h2 className="sx-h">Site performance</h2>
    <div className="sx-pair">
      <Card title="Page speed" hint={`Google Lighthouse${o.trends.speed.length ? ` · tested ${full(o.trends.speed[o.trends.speed.length - 1].date)}` : ""}`} action={{ href: speedHref, label: s.speed === null ? "Run PageSpeed" : "Open report" }}>
        {s.speed === null ? <p className="sx-empty">No speed test saved yet. Run PageSpeed to see scores and load metrics.</p> : <>
          <div className="sx-rings"><div><RingScore value={o.speed.mobile} label="Mobile performance" size={76} /><small>Mobile</small></div><div><RingScore value={o.speed.desktop} label="Desktop performance" size={76} /><small>Desktop</small></div></div>
          {metricsOf("mobile").length > 0 && <div className="sx-metrics">{metricsOf("mobile").map(([name, value]) => <Row key={name} name={`${name} (mobile)`} value={value} />)}</div>}</>}
      </Card>
      <Card title="Site audit" hint={o.technical ? `${o.technical.pageCount} pages crawled${o.technical.completedAt ? ` · ${full(o.technical.completedAt)}` : ""}` : undefined} action={{ href: auditHref, label: o.technical ? "Open audit" : "Run audit" }}>
        {!o.technical ? <p className="sx-empty">No audit yet. Run one to see errors, warnings and the most common problems.</p> : <>
          <DonutChart label="Open issues by severity" slices={[{ label: "Errors", value: o.technical.counts.critical, tone: "bad" }, { label: "Warnings", value: o.technical.counts.warning, tone: "ok" }, { label: "Notices", value: o.technical.counts.notice, tone: "none" }]} />
          {o.technical.topIssues.length > 0 && <ul className="sx-list">{o.technical.topIssues.slice(0, 5).map((issue) => <li key={issue.title}><i data-severity={issue.severity}>{issue.severity}</i><span>{issue.title}</span><b>{issue.count}</b></li>)}</ul>}</>}
      </Card>
    </div>

    <Card title="Top Keywords" hint={search ? `Google Search Console · ${search.startDate ? reportDate(search.startDate) : "saved report"}${search.endDate ? ` – ${reportDate(search.endDate)}` : ""}` : "Real queries from Google Search Console"} action={{ href: searchHref, label: "Open Search Console" }}>
      {search?.queries.length ? <div className="sx-keyword-report">
        <div className="sx-keyword-summary" aria-label="Keyword summary">
          <div><span>Top-10 query impression share</span><strong>{s.searchVisibility === null ? "—" : `${s.searchVisibility}%`}</strong><MiniArea values={history.map((row) => row.impressions)} label="Search impressions over time" /></div>
          <div><span>Queries in top 10</span><strong>{topTenKeywords}</strong><small>of {search.queries.length} reported queries</small></div>
        </div>
        <div className="sx-keyword-table"><TopKeywordsTable domain={domain} rows={keywordRows} /></div>
      </div> : <p className="sx-empty">No Search Console keyword report is saved yet. Connect Search Console and run a query report to see real rankings.</p>}
    </Card>

    <h2 className="sx-h">Analysis</h2>
    <div className="sx-pair">
      <Card title="Keyword rankings" hint={search?.startDate && search.endDate ? `${reportDate(search.startDate)} – ${reportDate(search.endDate)}` : "Where your search queries rank on Google"} action={{ href: "/dashboard/strategy", label: "Keyword strategy" }}>
        {search ? <ColumnChart label="Keywords by Google position" data={distRows} empty="No ranking data yet." /> : <p className="sx-empty">Connect Search Console to see how your keywords are distributed by position.</p>}
      </Card>
      <Card title="Competitors" hint="Domains you track">
        {o.competitors && o.competitors.length > 0 ? <ul className="sx-list">{o.competitors.map((name) => <li key={name}><span>{name}</span></li>)}</ul> : <p className="sx-empty">No competitors saved. Add them in your website settings.</p>}
        <p className="sx-hint">Compare keywords and backlink exports with your own saved data.</p><Link href={`/dashboard/research/${encodeURIComponent(domain)}#research-imports`}>Import competitor research</Link>
      </Card>
    </div>

    <h2 className="sx-h">Improvements</h2>
    <Card title="Total ideas" hint={o.technical?.completedAt ? `Audit of ${full(o.technical.completedAt)}` : "Open findings from your site audits"} action={{ href: "/dashboard/tools/audit", label: o.technical ? "Open audit" : "Run audit" }}>
      {o.ideas.total ? <IdeasCard ideas={o.ideas} /> : <p className="sx-empty">{o.technical ? "No open findings. Run another audit after changing your site." : "Run a site audit to get improvement ideas."}</p>}
    </Card>
    <div className="gin">
      <Card title="Pages to improve" hint={o.technical?.completedAt ? `Audit of ${full(o.technical.completedAt)}` : undefined}>
        <PagesToImprove domain={domain} pages={o.pagesToImprove.slice(0, 10)} />
      </Card>
    </div>
    <div className="sx-pair">
      <Card title="What to do next" hint="Ordered by impact">
        {o.recommendations.length ? <ol className="sx-actions">{o.recommendations.slice(0, 6).map((item) => <li key={item.title} data-severity={item.severity}><div><b>{item.title}</b><p>{item.detail}</p></div><Link href={item.href}>Open</Link></li>)}</ol> : <p className="sx-empty">Nothing urgent. Keep running audits and checks to catch changes early.</p>}
      </Card>
      <Card title="Backlinks and authority" hint="Referring domains, toxicity, Authority Score">
        <p className="sx-hint">Import discovered backlinks to inspect anchors, referring pages and provider-reported gains or losses.</p><Link href={`/dashboard/research/${encodeURIComponent(domain)}#research-imports`}>Open backlink imports</Link>
        {o.missing.length > 0 && <p className="sx-hint">To improve this page connect or run: {o.missing.join(", ")}.</p>}
      </Card>
    </div>
    <p className="sx-foot">{domain}</p>
  </div>;
}
